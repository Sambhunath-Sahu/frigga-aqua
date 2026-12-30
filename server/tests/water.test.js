import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import { boot, HSR, key, WHITEFIELD } from './helpers/app.js';

let t; let adm; let s;
beforeAll(async () => { t = await boot(); adm = await t.admin(); s = await t.approvedSupplier(adm); });
afterAll(() => t.shutdown());

const stockOf = async (id) => (await t.models.Product.findById(id)).stock;
const search = (at, extra = {}) => t.api.get('/api/products').query({ ...at, limit: 100, ...extra });

describe('discovery', () => {
  test('lists stocked products with distance and an estimate, using the supplier\'s own radius', async () => {
    const p = await t.product(s);
    const near = (await search(HSR)).body.data.find((x) => x._id === p._id);
    expect(near.distanceKm).toBeCloseTo(0.8, 0);
    expect(near.eta.maxMinutes).toBeGreaterThan(near.eta.minMinutes);
    expect(near.supplier).toMatchObject({ businessName: 'Test Water Co', verified: true });
    // Whitefield is about 13 km away and this supplier delivers up to 8 km.
    expect((await search(WHITEFIELD)).body.data.some((x) => x._id === p._id)).toBe(false);
  });

  test('never exposes a supplier\'s phone, email or documents', async () => {
    await t.product(s);
    const body = JSON.stringify([(await search(HSR)).body, (await t.api.get(`/api/suppliers/${s.id}`)).body, (await t.api.get('/api/suppliers').query(HSR)).body]);
    expect(body).not.toMatch(/"(phone|email|documents|owner|drivers)"/);
  });

  test('hides out of stock, unavailable, unapproved and closed', async () => {
    const [sold, off] = [await t.product(s, { stock: 0 }), await t.product(s, { available: false })];
    const pending = await t.pendingSupplier();
    const hidden = await t.product(pending);
    const ids = (await search(HSR)).body.data.map((x) => x._id);
    for (const p of [sold, off, hidden]) expect(ids).not.toContain(p._id);
    await s.patch('/api/supplier/profile').send({ acceptingOrders: false });
    expect((await search(HSR)).body.data).toHaveLength(0);
    await s.patch('/api/supplier/profile').send({ acceptingOrders: true });
  });

  test('drops a supplier whose required document has expired', async () => {
    await t.product(s);
    const before = await t.models.Supplier.findById(s.id);
    await t.models.Supplier.updateOne({ _id: s.id }, { complianceValidUntil: new Date(Date.now() - 1000) });
    expect((await search(HSR)).body.data).toHaveLength(0);
    await t.models.Supplier.updateOne({ _id: s.id }, { complianceValidUntil: before.complianceValidUntil });
  });

  test('filters by size, searches safely and sorts by price', async () => {
    await t.product(s, { name: 'Blue Spring', size: '1L', pricePaise: 2000 });
    await t.product(s, { name: 'Blue Lake', size: '1L', pricePaise: 1500 });
    const res = (await search(HSR, { size: '1L', q: 'blue', sort: 'price' })).body.data;
    expect(res.map((p) => p.name)).toEqual(['Blue Lake', 'Blue Spring']);
    expect((await search(HSR, { q: '.*' })).body.data).toHaveLength(0);
  });

  test('refuses a location outside the service area', async () => {
    expect((await search({ lat: 51.5, lng: -0.1 })).status).toBe(400);
  });

  test('address search caches geocoder answers and never invents a place', async () => {
    const find = (q) => t.api.get('/api/geo/search').query({ q });
    expect((await find('Whitefield')).body.data[0]).toMatchObject(WHITEFIELD);
    await find('whitefield ');
    expect(t.geocoder.seen).toHaveLength(1);
    expect((await find('nowhere at all')).body.data).toEqual([]);
  });
});

describe('cart', () => {
  test('adds, updates, totals and removes', async () => {
    const c = await t.customer(); const p = await t.product(s);
    const put = (quantity) => c.put('/api/customer/cart/items').send({ productId: p._id, quantity });
    expect((await put(2)).body.data).toMatchObject({ itemsPaise: 14000, totalPaise: 14000 });
    expect((await put(3)).body.data.items[0].quantity).toBe(3);
    expect((await put(11)).body.error.code).toBe('INSUFFICIENT_STOCK');
    expect((await put(0)).body.data.items).toHaveLength(0);
  });

  test('holds one supplier at a time and asks before replacing', async () => {
    const other = await t.approvedSupplier(adm); const c = await t.customer();
    const [p1, p2] = [await t.product(s), await t.product(other)];
    await c.put('/api/customer/cart/items').send({ productId: p1._id, quantity: 1 });
    expect((await c.put('/api/customer/cart/items').send({ productId: p2._id, quantity: 1 })).body.error.code).toBe('DIFFERENT_SUPPLIER');
    const res = await c.put('/api/customer/cart/items').send({ productId: p2._id, quantity: 1, replaceCart: true });
    expect(res.body.data.items.map((i) => i.product)).toEqual([p2._id]);
  });
});

describe('ordering', () => {
  test('saves the order, takes the stock, empties the cart and tells the supplier', async () => {
    const c = await t.customer(); const p = await t.product(s);
    const res = await t.order(c, p._id, 3);
    expect(res.status).toBe(201);
    const saved = await t.models.Order.findById(res.body.data.order._id);
    expect(saved).toMatchObject({ status: 'PENDING', totalPaise: 21000, commissionPaise: 2100, paymentMethod: 'cod' });
    expect(await stockOf(p._id)).toBe(7);
    expect((await c.get('/api/customer/cart')).body.data.items).toHaveLength(0);
    expect((await s.get('/api/supplier/notifications')).status).toBe(404);
    expect((await s.get('/api/notifications')).body.data[0].title).toContain(saved.number);
  });

  test('ten customers racing for the last 3 cans: exactly 3 succeed and stock ends at 0', async () => {
    const p = await t.product(s, { stock: 3 });
    const customers = await Promise.all(Array.from({ length: 10 }, () => t.customer()));
    const results = await Promise.all(customers.map((c) => t.order(c, p._id, 1)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(7);
    expect(await stockOf(p._id)).toBe(0);
  });

  test('a double-clicked order is created once', async () => {
    const c = await t.customer(); const p = await t.product(s);
    await c.put('/api/customer/cart/items').send({ productId: p._id, quantity: 1 });
    const body = { addressId: c.addressId, paymentMethod: 'cod', expectedTotalPaise: 7000, idempotencyKey: key() };
    const [a, b] = await Promise.all([1, 2].map(() => c.post('/api/customer/orders').send(body)));
    expect(a.body.data.order._id).toBe(b.body.data.order._id);
    expect(await stockOf(p._id)).toBe(9);
  });

  test('refuses a stale price', async () => {
    const c = await t.customer(); const p = await t.product(s);
    await c.put('/api/customer/cart/items').send({ productId: p._id, quantity: 1 });
    await s.patch(`/api/supplier/products/${p._id}`).send({ pricePaise: 9000 });
    const res = await c.post('/api/customer/orders').send({ addressId: c.addressId, paymentMethod: 'cod', expectedTotalPaise: 7000, idempotencyKey: key() });
    expect(res.body.error).toMatchObject({ code: 'PRICE_CHANGED', details: { totalPaise: 9000 } });
  });

  test('refuses an address beyond the supplier\'s radius, and COD where it is not offered', async () => {
    const p = await t.product(s);
    expect((await t.order(await t.customer(WHITEFIELD), p._id)).body.error.code).toBe('OUT_OF_RANGE');
    await s.patch('/api/supplier/profile').send({ codSupported: false });
    expect((await t.order(await t.customer(), p._id)).body.error.code).toBe('COD_UNAVAILABLE');
    await s.patch('/api/supplier/profile').send({ codSupported: true });
  });

  test('charges delivery below the free threshold only', async () => {
    const c = await t.customer(); const p = await t.product(s);
    await s.patch('/api/supplier/profile').send({ deliveryFeePaise: 2000, freeDeliveryAbovePaise: 14000 });
    const put = (quantity) => c.put('/api/customer/cart/items').send({ productId: p._id, quantity });
    expect((await put(1)).body.data.totalPaise).toBe(9000);
    expect((await put(2)).body.data.totalPaise).toBe(14000);
    await s.patch('/api/supplier/profile').send({ deliveryFeePaise: 0, freeDeliveryAbovePaise: null });
  });
});

describe('fulfilment', () => {
  test('runs from acceptance to delivery, then confirmation and rating', async () => {
    const c = await t.customer(); const p = await t.product(s);
    const { _id: id } = (await t.order(c, p._id)).body.data.order;

    // The supplier sees the area, but no name, phone or street, until they accept.
    const before = (await s.get('/api/supplier/orders?state=new')).body.data.find((o) => o._id === id);
    expect(before.address).toEqual({ locality: 'HSR Layout', city: 'Bengaluru', state: 'Karnataka', pincode: '560102' });
    const accepted = await t.step(s, 'order', id, 'ACCEPTED');
    expect(accepted.body.data.address).toMatchObject({ line1: '12 Test Street', contactPhone: expect.stringMatching(/^\+91/) });

    expect((await t.step(s, 'order', id, 'DELIVERED')).body.error.code).toBe('INVALID_TRANSITION');
    await t.step(s, 'order', id, 'PREPARING');
    expect((await s.post(`/api/supplier/orders/order/${id}/status`).send({ status: 'DRIVER_ASSIGNED' })).body.error.code).toBe('DRIVER_REQUIRED');
    for (const st of ['DRIVER_ASSIGNED', 'OUT_FOR_DELIVERY']) expect((await t.step(s, 'order', id, st)).status).toBe(200);
    expect((await c.post(`/api/customer/orders/order/${id}/review`).send({ rating: 5 })).body.error.code).toBe('NOT_DELIVERED');
    expect((await t.step(s, 'order', id, 'DELIVERED')).status).toBe(200);
    expect((await t.models.Payment.findOne({ target: id })).status).toBe('cod_collected');

    expect((await c.post(`/api/customer/orders/order/${id}/confirm`)).status).toBe(200);
    expect((await c.post(`/api/customer/orders/order/${id}/review`).send({ rating: 4, comment: 'On time' })).status).toBe(201);
    expect((await c.post(`/api/customer/orders/order/${id}/review`).send({ rating: 1 })).body.error.code).toBe('ALREADY_REVIEWED');
    expect((await t.api.get(`/api/suppliers/${s.id}`)).body.data).toMatchObject({ ratingAvg: 4, ratingCount: 1 });
    const detail = (await c.get(`/api/customer/orders/order/${id}`)).body.data;
    expect(detail.history.map((h) => h.status)).toEqual(['PENDING', 'ACCEPTED', 'PREPARING', 'DRIVER_ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED']);
  });

  test('cancelling and rejecting both return the stock', async () => {
    const c = await t.customer(); const p = await t.product(s);
    const one = (await t.order(c, p._id, 4)).body.data.order._id;
    const two = (await t.order(c, p._id, 2)).body.data.order._id;
    expect(await stockOf(p._id)).toBe(4);
    expect((await c.post(`/api/customer/orders/order/${one}/cancel`).send({})).body.data.status).toBe('CANCELLED');
    expect((await t.step(s, 'order', two, 'REJECTED')).body.error.code).toBe('REASON_REQUIRED');
    expect((await t.step(s, 'order', two, 'REJECTED', { reason: 'Vehicle breakdown' })).status).toBe(200);
    expect(await stockOf(p._id)).toBe(10);
  });

  test('customers cannot cancel once it is being prepared', async () => {
    const c = await t.customer(); const p = await t.product(s);
    const id = (await t.order(c, p._id)).body.data.order._id;
    for (const st of ['ACCEPTED', 'PREPARING']) await t.step(s, 'order', id, st);
    expect((await c.post(`/api/customer/orders/order/${id}/cancel`).send({})).body.error.code).toBe('NOT_CANCELLABLE');
  });

  test('accept and cancel at the same moment: one wins, stock stays right', async () => {
    const c = await t.customer(); const p = await t.product(s);
    const id = (await t.order(c, p._id, 1)).body.data.order._id;
    const [a, b] = await Promise.all([t.step(s, 'order', id, 'ACCEPTED'), c.post(`/api/customer/orders/order/${id}/cancel`).send({})]);
    const { status } = await t.models.Order.findById(id);
    // Cancelling right after acceptance is allowed, so both may succeed, but the end state must be consistent.
    expect([a.status, b.status]).toContain(200);
    expect(await stockOf(p._id)).toBe(status === 'CANCELLED' ? 10 : 9);
  });

  test('other customers and suppliers cannot see or change it', async () => {
    const c = await t.customer(); const p = await t.product(s);
    const id = (await t.order(c, p._id)).body.data.order._id;
    const [stranger, rival] = [await t.customer(), await t.pendingSupplier()];
    expect((await stranger.get(`/api/customer/orders/order/${id}`)).status).toBe(404);
    expect((await stranger.post(`/api/customer/orders/order/${id}/cancel`).send({})).status).toBe(404);
    expect((await t.step(rival, 'order', id, 'ACCEPTED')).status).toBe(404);
  });
});
