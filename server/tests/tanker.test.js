import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import { boot, HSR, key, WHITEFIELD } from './helpers/app.js';

let t; let adm; let s;
beforeAll(async () => { t = await boot(); adm = await t.admin(); s = await t.approvedSupplier(adm); });
afterAll(() => t.shutdown());

const search = (extra = {}) => t.api.get('/api/tankers').query({ ...HSR, ...extra });
const inHours = (h) => new Date(Math.ceil(Date.now() / 1800_000) * 1800_000 + h * 3600_000).toISOString();
const slots = (tanker) => t.models.TankerSlot.countDocuments({ tanker });

describe('registration and verification', () => {
  test('normalises the number, starts pending and stays hidden', async () => {
    const res = await s.post('/api/supplier/tankers').send(t.tankerBody({ registrationNumber: 'ka-05 mn 7788' }));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ registrationNumber: 'KA05MN7788', status: 'pending', potable: false });
    expect((await search()).body.data.some((x) => x._id === res.body.data._id)).toBe(false);
    expect((await s.post('/api/supplier/tankers').send(t.tankerBody({ registrationNumber: 'KA05MN7788' }))).status).toBe(409);
  });

  test('refuses an unsupported capacity and an unlisted use such as drinking', async () => {
    expect((await s.post('/api/supplier/tankers').send(t.tankerBody({ capacityLitres: 7000 }))).status).toBe(400);
    expect((await s.post('/api/supplier/tankers').send(t.tankerBody({ usages: ['drinking'] }))).status).toBe(400);
  });

  test('cannot be verified without its documents', async () => {
    const tk = (await s.post('/api/supplier/tankers').send(t.tankerBody())).body.data;
    const res = await adm.post(`/api/admin/tankers/${tk._id}/decision`).send({ status: 'verified' });
    expect(res.body.error.code).toBe('DOCUMENTS_MISSING');
  });

  test('changing a verified fact sends it back for review', async () => {
    const tk = await t.verifiedTanker(adm, s);
    expect((await s.patch(`/api/supplier/tankers/${tk._id}`).send({ basePricePaise: 95000 })).body.data.status).toBe('verified');
    expect((await s.patch(`/api/supplier/tankers/${tk._id}`).send({ waterSource: 'open_well' })).body.data.status).toBe('pending');
  });
});

describe('potable and non-potable separation', () => {
  test('a potable claim means nothing until an admin verifies an in-date report', async () => {
    const tk = await t.verifiedTanker(adm, s, { declaredPotable: true, capacityLitres: 10000 });
    const shown = async () => (await search({ capacity: 10000 })).body.data[0].classification;
    expect(await shown()).toBe('non_potable');
    expect((await adm.post(`/api/admin/tankers/${tk._id}/potability`).send({ potable: true })).body.error.code).toBe('REPORT_REQUIRED');

    const { documents } = (await t.attach(s, `/api/supplier/tankers/${tk._id}/documents`, 'water_quality_report')).body.data;
    await adm.post(`/api/admin/tankers/${tk._id}/documents/${documents.at(-1)._id}`).send({ status: 'verified' });
    expect((await adm.post(`/api/admin/tankers/${tk._id}/potability`).send({ potable: true })).body.data.potable).toBe(true);
    expect(await shown()).toBe('potable_verified');
    expect((await search({ potableOnly: true })).body.data.map((x) => x._id)).toEqual([tk._id]);

    // The label lapses with the report. Nobody has to remember to remove it.
    await t.models.Tanker.updateOne({ _id: tk._id }, { potableVerifiedUntil: new Date(Date.now() - 1000) });
    expect(await shown()).toBe('non_potable');
  });

  test('potable cannot be granted when the supplier never declared it', async () => {
    const tk = await t.verifiedTanker(adm, s);
    expect((await adm.post(`/api/admin/tankers/${tk._id}/potability`).send({ potable: true })).body.error.code).toBe('NOT_DECLARED');
  });

  test('the customer must acknowledge non-potable water, and drinking is not a bookable use', async () => {
    const tk = await t.verifiedTanker(adm, s); const c = await t.customer();
    expect((await t.book(c, tk._id, { acknowledgeNonPotable: false })).body.error.code).toBe('NON_POTABLE_ACK_REQUIRED');
    expect((await t.book(c, tk._id, { usage: 'drinking' })).status).toBe(400);
    expect((await t.book(c, tk._id, { usage: 'construction' })).body.error.code).toBe('USAGE_NOT_SUPPORTED');
  });
});

describe('discovery and pricing', () => {
  test('filters by capacity and use, and shows source, price and distance', async () => {
    const tk = await t.verifiedTanker(adm, s, { capacityLitres: 12000, usages: ['construction'] });
    const [hit] = (await search({ capacity: 12000, usage: 'construction' })).body.data;
    expect(hit).toMatchObject({ _id: tk._id, waterSource: 'borewell', price: { totalPaise: 90000 } });
    expect((await search({ capacity: 12000, usage: 'gardening' })).body.data).toHaveLength(0);
  });

  test('adds the distance charge beyond the included kilometres', async () => {
    const far = await t.approvedSupplier(adm, { serviceRadiusKm: 30 });
    const tk = await t.verifiedTanker(adm, far, { capacityLitres: 20000, serviceRadiusKm: 30 });
    const [hit] = (await t.api.get('/api/tankers').query({ ...WHITEFIELD, capacity: 20000 })).body.data;
    expect(hit._id).toBe(tk._id);
    expect(hit.price.extraKm).toBe(Math.ceil(hit.distanceKm - 5));
    expect(hit.price.totalPaise).toBe(90000 + hit.price.extraKm * 5000);
  });

  test('respects operating hours', async () => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    const closed = hour < 12 ? { from: 20, to: 22 } : { from: 1, to: 3 };
    const tk = await t.verifiedTanker(adm, s, { capacityLitres: 1000, hours: closed });
    expect((await search({ capacity: 1000 })).body.data).toHaveLength(0);
    expect((await t.book(await t.customer(), tk._id)).body.error.code).toBe('OUTSIDE_HOURS');
  });
});

describe('booking conflicts', () => {
  test('eight customers racing for one slot: exactly one gets it', async () => {
    const tk = await t.verifiedTanker(adm, s); const startsAt = inHours(24);
    const customers = await Promise.all(Array.from({ length: 8 }, () => t.customer()));
    const results = await Promise.all(customers.map((c) => t.book(c, tk._id, { startsAt })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.body.error?.code === 'SLOT_TAKEN')).toHaveLength(7);
    expect(await t.models.TankerBooking.countDocuments({ tanker: tk._id })).toBe(1);
    expect(await t.models.Payment.countDocuments({ target: { $in: await t.models.TankerBooking.distinct('_id', { tanker: tk._id }) } })).toBe(1);
  });

  test('a double-clicked booking returns the same booking, not "slot taken"', async () => {
    const tk = await t.verifiedTanker(adm, s); const c = await t.customer();
    const same = { startsAt: inHours(24), idempotencyKey: key() };
    const [a, b] = await Promise.all([t.book(c, tk._id, same), t.book(c, tk._id, same)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.data.order._id).toBe(b.body.data.order._id);
  });

  test('a partial overlap is refused, back to back is allowed', async () => {
    const tk = await t.verifiedTanker(adm, s, { tripMinutes: 120 }); const c = await t.customer();
    expect((await t.book(c, tk._id, { startsAt: inHours(48) })).status).toBe(201);
    expect((await t.book(c, tk._id, { startsAt: inHours(49.5) })).body.error.code).toBe('SLOT_TAKEN');
    expect((await t.book(c, tk._id, { startsAt: inHours(46.5) })).body.error.code).toBe('SLOT_TAKEN');
    expect((await t.book(c, tk._id, { startsAt: inHours(50) })).status).toBe(201);
  });

  test('a booked tanker disappears from search for that time only', async () => {
    const tk = await t.verifiedTanker(adm, s, { capacityLitres: 2000 });
    await t.book(await t.customer(), tk._id, { startsAt: inHours(24) });
    expect((await search({ capacity: 2000, startsAt: inHours(25) })).body.data).toHaveLength(0);
    expect((await search({ capacity: 2000, startsAt: inHours(30) })).body.data).toHaveLength(1);
    expect((await t.api.get(`/api/tankers/${tk._id}/availability`)).body.data.busy).toHaveLength(4);
  });

  test.each([['cancelled', 'CANCELLED'], ['rejected', 'REJECTED']])('a %s booking frees the slot', async (_, status) => {
    const tk = await t.verifiedTanker(adm, s); const c = await t.customer(); const startsAt = inHours(72);
    const id = (await t.book(c, tk._id, { startsAt })).body.data.order._id;
    expect(await slots(tk._id)).toBe(4);
    if (status === 'CANCELLED') await c.post(`/api/customer/orders/booking/${id}/cancel`).send({ reason: 'Not needed' });
    else await t.step(s, 'booking', id, 'REJECTED', { reason: 'Under repair' });
    expect(await slots(tk._id)).toBe(0);
    expect((await t.book(await t.customer(), tk._id, { startsAt })).status).toBe(201);
  });

  test('refuses times that are too soon or too far ahead', async () => {
    const tk = await t.verifiedTanker(adm, s); const c = await t.customer();
    for (const at of [Date.now() + 10 * 60_000, Date.now() + 20 * 86400_000]) {
      expect((await t.book(c, tk._id, { startsAt: new Date(at).toISOString() })).body.error.code).toBe('INVALID_SLOT');
    }
  });
});

test('the full delivery workflow runs in order, ending with a complaint', async () => {
  const tk = await t.verifiedTanker(adm, s); const c = await t.customer();
  const id = (await t.book(c, tk._id)).body.data.order._id;
  expect((await t.step(s, 'booking', id, 'DISPATCHED')).body.error.code).toBe('INVALID_TRANSITION');
  for (const st of ['ACCEPTED', 'DRIVER_ASSIGNED', 'DISPATCHED']) expect((await t.step(s, 'booking', id, st)).status).toBe(200);
  expect((await c.post(`/api/customer/orders/booking/${id}/cancel`).send({})).body.error.code).toBe('NOT_CANCELLABLE');
  for (const st of ['OUT_FOR_DELIVERY', 'ARRIVED', 'FILLING', 'DELIVERED']) expect((await t.step(s, 'booking', id, st)).status).toBe(200);
  const detail = (await c.get(`/api/customer/orders/booking/${id}`)).body.data;
  expect(detail).toMatchObject({ status: 'DELIVERED', driver: { name: 'Driver One' }, potableVerified: false, nonPotableAcknowledged: true });
  expect(detail.history).toHaveLength(8);
  expect((await c.post(`/api/customer/orders/booking/${id}/confirm`)).status).toBe(200);
  expect((await c.post(`/api/customer/orders/booking/${id}/complaints`).send({ category: 'short_quantity', description: 'The tank was only half filled.' })).status).toBe(201);
});
