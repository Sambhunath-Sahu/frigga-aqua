import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import { boot, HSR, PASSWORD } from './helpers/app.js';

let t; let adm;
beforeAll(async () => { t = await boot(); adm = await t.admin(); });
afterAll(() => t.shutdown());

describe('supplier approval', () => {
  test('is blocked until every required document is verified', async () => {
    const s = await t.pendingSupplier();
    const decide = () => adm.post(`/api/admin/suppliers/${s.id}/decision`).send({ status: 'approved' });
    expect((await decide()).body.error).toMatchObject({ code: 'DOCUMENTS_MISSING', details: expect.arrayContaining([expect.objectContaining({ type: 'fssai_licence' })]) });
    for (const type of ['identity_proof', 'business_registration', 'fssai_licence']) await t.attach(s, '/api/supplier/documents', type);
    expect((await decide()).status).toBe(409); // uploaded is not the same as verified
    const { documents } = (await adm.get(`/api/admin/suppliers/${s.id}`)).body.data;
    for (const d of documents) await adm.post(`/api/admin/suppliers/${s.id}/documents/${d._id}`).send({ status: 'verified' });
    expect((await decide()).body.data.status).toBe('approved');
    expect((await s.get('/api/notifications')).body.data[0].title).toMatch(/approved/);
    expect((await t.api.get(`/api/suppliers/${s.id}`)).status).toBe(200);
  });

  test('suspension hides the supplier at once and blocks new orders', async () => {
    const s = await t.approvedSupplier(adm); const p = await t.product(s); const c = await t.customer();
    expect((await adm.post(`/api/admin/suppliers/${s.id}/decision`).send({ status: 'suspended' })).status).toBe(400); // needs a reason
    await adm.post(`/api/admin/suppliers/${s.id}/decision`).send({ status: 'suspended', reason: 'Quality complaints' });
    expect((await t.api.get(`/api/suppliers/${s.id}`)).status).toBe(404);
    expect((await t.order(c, p._id)).body.error.code).toBe('SUPPLIER_UNAVAILABLE');
  });

  test('rejecting a required document takes an approved supplier offline', async () => {
    const s = await t.approvedSupplier(adm);
    const doc = (await adm.get(`/api/admin/suppliers/${s.id}`)).body.data.documents.find((d) => d.type === 'fssai_licence');
    const res = await adm.post(`/api/admin/suppliers/${s.id}/documents/${doc._id}`).send({ status: 'rejected', note: 'Licence number does not match' });
    expect(res.body.data.status).toBe('suspended');
  });

  test('adding a new service sends an approved supplier back to review', async () => {
    const s = await t.approvedSupplier(adm, { services: { drinkingWater: true, tankerWater: false } });
    expect((await s.post('/api/supplier/tankers').send(t.tankerBody())).body.error.code).toBe('SERVICE_NOT_OFFERED');
    expect((await s.patch('/api/supplier/profile').send({ services: { drinkingWater: true, tankerWater: true } })).body.data.status).toBe('pending');
  });
});

describe('documents', () => {
  test('are private to the owner and admins', async () => {
    const [s, rival, c] = [await t.pendingSupplier(), await t.pendingSupplier(), await t.customer()];
    const file = (await t.attach(s, '/api/supplier/documents', 'identity_proof')).body.data.documents[0].file;
    const url = `/api/files/${file}`;
    expect((await s.get(url)).headers['content-type']).toMatch(/pdf/);
    expect((await adm.get(url)).status).toBe(200);
    expect((await rival.get(url)).status).toBe(404);
    expect((await c.get(url)).status).toBe(404);
    expect((await t.api.get(url)).status).toBe(401);
    expect((await t.api.get(`/api/files/public/${file}`)).status).toBe(404);
  });

  test('a disguised or oversized file is refused', async () => {
    const s = await t.pendingSupplier();
    const send = (buf) => s.post('/api/supplier/documents').field('type', 'identity_proof').attach('file', buf, { filename: 'id.pdf', contentType: 'application/pdf' });
    expect((await send(Buffer.from('<script>alert(1)</script>'))).body.error.code).toBe('UNSUPPORTED_FILE');
    expect((await send(Buffer.alloc(6 * 1024 * 1024))).body.error.code).toBe('UPLOAD_ERROR');
  });

  test('expiring documents show up in the compliance list', async () => {
    const s = await t.pendingSupplier();
    const doc = (await t.attach(s, '/api/supplier/documents', 'fssai_licence', new Date(Date.now() + 10 * 86400_000).toISOString())).body.data.documents[0];
    await adm.post(`/api/admin/suppliers/${s.id}/documents/${doc._id}`).send({ status: 'verified' });
    expect((await adm.get('/api/admin/compliance')).body.data).toEqual(expect.arrayContaining([expect.objectContaining({ supplierId: s.id, type: 'fssai_licence', expired: false })]));
  });
});

test('deactivating a customer ends their session immediately', async () => {
  const c = await t.customer();
  await adm.patch(`/api/admin/customers/${c.user._id}`).send({ isActive: false });
  expect((await c.get('/api/auth/me')).status).toBe(401);
  expect((await t.api.post('/api/auth/login').send({ email: c.email, password: PASSWORD })).body.error.code).toBe('ACCOUNT_DISABLED');
  await adm.patch(`/api/admin/customers/${c.user._id}`).send({ isActive: true });
  expect((await t.api.post('/api/auth/login').send({ email: c.email, password: PASSWORD })).status).toBe(200);
});

test('complaints reach the supplier and admin, and the outcome reaches the customer', async () => {
  const s = await t.approvedSupplier(adm); const p = await t.product(s); const c = await t.customer();
  const id = (await t.order(c, p._id)).body.data.order._id;
  const cp = (await c.post(`/api/customer/orders/order/${id}/complaints`).send({ category: 'water_quality', description: 'The water has a strange smell.' })).body.data;
  const seen = (await s.get('/api/supplier/complaints')).body.data[0];
  expect(seen).toMatchObject({ _id: cp._id, status: 'open' });
  expect(seen.customer).toBeUndefined();
  expect((await s.post(`/api/supplier/complaints/${cp._id}/respond`).send({ supplierResponse: 'We will replace the can today.' })).status).toBe(200);
  expect((await adm.patch(`/api/admin/complaints/${cp._id}`).send({ status: 'resolved' })).status).toBe(400); // needs an outcome
  await adm.patch(`/api/admin/complaints/${cp._id}`).send({ status: 'resolved', resolution: 'Replacement delivered' });
  expect((await c.get('/api/notifications')).body.data[0]).toMatchObject({ body: 'Replacement delivered' });
});

test('admins can cancel an active order with a reason, and it is audited', async () => {
  const s = await t.approvedSupplier(adm); const p = await t.product(s); const c = await t.customer();
  const id = (await t.order(c, p._id)).body.data.order._id;
  for (const st of ['ACCEPTED', 'PREPARING']) await t.step(s, 'order', id, st);
  expect((await adm.post(`/api/admin/orders/order/${id}/cancel`).send({})).body.error.code).toBe('REASON_REQUIRED');
  expect((await adm.post(`/api/admin/orders/order/${id}/cancel`).send({ reason: 'Supplier unreachable' })).body.data.status).toBe('CANCELLED');
  expect((await adm.get('/api/admin/audit')).body.data[0]).toMatchObject({ action: 'order.cancel', details: { reason: 'Supplier unreachable' } });
});

test('analytics match the database', async () => {
  const before = (await adm.get('/api/admin/overview')).body.data;
  const s = await t.approvedSupplier(adm); const p = await t.product(s); const c = await t.customer();
  const done = (await t.order(c, p._id, 2)).body.data.order._id;
  await t.order(c, p._id, 1);
  for (const st of ['ACCEPTED', 'PREPARING', 'DRIVER_ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED']) await t.step(s, 'order', done, st);
  const after = (await adm.get('/api/admin/overview')).body.data;
  expect(after.orders.total - before.orders.total).toBe(2);
  expect(after.orders.completed - before.orders.completed).toBe(1);
  expect(after.platformRevenuePaise - before.platformRevenuePaise).toBe(1400); // 10% of 14000
  expect(after.daily.at(-1).orders).toBe(after.orders.total);
  expect(after.customers).toBe(await t.models.User.countDocuments({ role: 'customer' }));
  expect((await s.get('/api/supplier/overview')).body.data).toMatchObject({ earningsPaise: 12600, monthEarningsPaise: 12600, total: { total: 2, pending: 1, completed: 1, today: 2 } });
});

describe('notifications tell the truth about email', () => {
  const lastStatus = async (user) => { await t.flushEmails(); return (await t.models.Notification.findOne({ user: user._id, type: 'order_placed' }).sort({ createdAt: -1 })).email; };

  test('accepted by the provider, or failed with the reason', async () => {
    const s = await t.approvedSupplier(adm); const p = await t.product(s); const c = await t.customer();
    await t.order(c, p._id);
    expect((await lastStatus(c.user)).status).toBe('accepted');
    t.mail.fail = true;
    expect((await t.order(c, p._id)).status).toBe(201); // a mail problem never blocks an order
    expect(await lastStatus(c.user)).toMatchObject({ status: 'failed', error: 'mailbox unavailable' });
    t.mail.fail = false;
  });
});

describe('platform', () => {
  test('health reports the database without leaking configuration', async () => {
    const res = await t.api.get('/api/health');
    expect(res.body.data).toMatchObject({ status: 'ok', database: 'connected' });
    expect(JSON.stringify(res.body)).not.toMatch(/mongodb|secret/i);
  });

  test('security headers, CORS allowlist and error shape', async () => {
    const res = await t.api.get('/api/config').set('Origin', 'https://evil.example');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect((await t.api.get('/api/config').set('Origin', 'http://client.test')).headers['access-control-allow-origin']).toBe('http://client.test');
    expect((await t.api.get('/api/nope')).body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });

  test('discovery uses the geospatial index', async () => {
    const plan = await t.models.Supplier.collection.aggregate([{ $geoNear: { near: { type: 'Point', coordinates: [HSR.lng, HSR.lat] }, distanceField: 'd', key: 'location', spherical: true } }]).explain();
    expect(JSON.stringify(plan)).toMatch(/GEO_NEAR_2DSPHERE/);
  });
});
