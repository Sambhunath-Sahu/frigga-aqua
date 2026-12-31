import { afterAll, beforeAll, beforeEach, describe, expect, test } from '@jest/globals';
import { boot, HSR } from './helpers/app.js';

let t; let adm; let s; let c;
beforeAll(async () => { t = await boot(); adm = await t.admin(); s = await t.approvedSupplier(adm); });
afterAll(() => t.shutdown());
beforeEach(async () => { c = await t.customer(); });

const ask = async (who, message, at = HSR) => (await who.post('/api/assistant').send({ message, ...at })).body.data;
async function onTheWay() {
  const id = (await t.order(c, (await t.product(s))._id)).body.data.order._id;
  for (const st of ['ACCEPTED', 'PREPARING', 'DRIVER_ASSIGNED']) await t.step(s, 'order', id, st);
  const find = async () => (await s.get('/api/supplier/orders?state=active&limit=100')).body.data.find((o) => o._id === id);
  return { id, token: (await find()).trackingToken, go: () => t.step(s, 'order', id, 'OUT_FOR_DELIVERY') };
}
const post = (token, at) => t.api.post(`/api/track/${token}`).send(at);
const detail = async (id, who = c) => (await who.get(`/api/customer/orders/order/${id}`)).body.data;

describe('live location', () => {
  test('is accepted only while on the way, shown to the customer, and wiped on delivery', async () => {
    const { id, token, go } = await onTheWay();
    const depot = { lat: 12.93, lng: 77.62 };
    expect((await post(token, depot)).body.error.code).toBe('NOT_ON_THE_WAY');
    await go();
    expect((await detail(id)).tracking).toBeNull();
    expect((await post(token, depot)).body.data.saved).toBe(true);
    const { tracking } = await detail(id);
    expect(tracking).toMatchObject({ ...depot, stale: false });
    expect(tracking.distanceKm).toBeCloseTo(3.3, 0);
    expect(tracking.eta.maxMinutes).toBeGreaterThan(tracking.eta.minMinutes);
    expect((await post(token, HSR)).body.data.saved).toBe(false); // throttled

    await t.step(s, 'order', id, 'DELIVERED');
    expect((await post(token, HSR)).status).toBe(404);
    expect((await t.models.Order.findById(id)).liveLocation).toBeUndefined();
  });

  test('an old position is marked stale instead of passing as live', async () => {
    const { id, token, go } = await onTheWay(); await go(); await post(token, HSR);
    await t.models.Order.updateOne({ _id: id }, { 'liveLocation.at': new Date(Date.now() - 10 * 60_000) });
    expect((await detail(id)).tracking.stale).toBe(true);
    expect((await ask(c, 'where is my order')).reply).toMatch(/last seen .*10 min ago/);
  });

  test('a forged link is refused, and the customer never receives the driver link', async () => {
    const { id, token, go } = await onTheWay(); await go();
    expect((await post(token.slice(0, -4) + (token.endsWith('0000') ? '1111' : '0000'), HSR)).status).toBe(404);
    expect(JSON.stringify(await detail(id))).not.toContain(token.split('.')[2]);
  });
});

describe('assistant: my orders', () => {
  test.each(['Where is my water now?', 'track my order', 'mera pani kahan hai', 'where is the driver location of my delivery', 'order status'])('"%s" gives the real status', async (q) => {
    await t.order(c, (await t.product(s))._id, 2);
    expect((await ask(c, q)).reply).toMatch(/waiting for the supplier|No driver has been assigned/);
  });

  test('gives the live distance and time from the driver\'s position', async () => {
    const { token, go } = await onTheWay(); await go(); await post(token, { lat: 12.93, lng: 77.62 });
    const { reply, links } = await ask(c, 'How long will it take?');
    expect(reply).toMatch(/3\.\d km from your address/);
    expect(reply).toMatch(/current position it should take about/);
    expect(links[0].to).toMatch(/^\/orders\/order\//);
    expect((await ask(c, 'who is the driver')).reply).toMatch(/Driver One.*\+919876543210/);
  });

  test('says so when there is no live location, rather than guessing', async () => {
    const { go } = await onTheWay(); await go();
    expect((await ask(c, 'where is it now')).reply).toMatch(/not sharing a live location/);
  });

  test('knows whether an order can still be cancelled, and never cancels it', async () => {
    const { id } = (await t.order(c, (await t.product(s))._id)).body.data.order; const real = (await t.models.Order.findOne({ customer: c.user._id }))._id;
    expect((await ask(c, 'cancel my order')).reply).toMatch(/can still be cancelled/);
    expect((await t.models.Order.findById(id ?? real)).status).toBe('PENDING');
    for (const st of ['ACCEPTED', 'PREPARING']) await t.step(s, 'order', real, st);
    expect((await ask(c, 'can i cancel?')).reply).toMatch(/too late/);
  });

  test('will not reveal another customer\'s order, even with its number', async () => {
    const { number } = (await t.order(c, (await t.product(s))._id)).body.data.order;
    const { reply } = await ask(await t.customer(), `where is ${number}`);
    expect(reply).toBe(`I cannot find ${number} in your account. Please check the number.`);
    expect((await ask(t.api, `where is ${number}`)).reply).toMatch(/sign in/);
  });
});

describe('assistant: everything else', () => {
  test('prices, stock and tankers come from the database', async () => {
    await t.product(s, { name: 'Assist Can', pricePaise: 6100, stock: 9 });
    expect((await ask(t.api, 'price of 20 litre can')).reply).toMatch(/Assist Can 20L, ₹61 .*9 in stock/);
    await t.verifiedTanker(adm, s, { capacityLitres: 12000 });
    expect((await ask(t.api, '12,000 litre tanker price')).reply).toMatch(/12,000 litre, ₹900/);
    expect((await ask(t.api, '7000 litre tanker')).reply).toMatch(/do not have a 7,000 litre/);
    expect((await ask(t.api, 'tanker price', {})).reply).toMatch(/Set your delivery location/);
  });

  test.each([
    ['can I drink the tanker water?', /do not drink/], ['How can I pay?', /Razorpay/], ['what is your refund policy', /refunded in full/], ['I want to become a supplier', /Register your business/],
    ['the water has a bad smell', /Raise a complaint/], ['which suppliers are near me', /deliver/], ['are suppliers verified', /FSSAI/], ['hello', /^Hello/], ['forgot my password', /reset link/],
    ['who won the cricket match', /only help with Frigga Aqua/], ['<script>alert(1)</script>', /only help/],
  ])('"%s"', async (q, expected) => { expect((await ask(t.api, q)).reply).toMatch(expected); });

  test('suppliers get their own numbers', async () => { expect((await ask(s, 'order status')).reply).toMatch(/new orders to answer/); });
});

test('demo data can be added once', async () => {
  const { seedDemo } = await import('../src/demo/seed.js');
  expect(await seedDemo()).toBe(true);
  expect(await seedDemo()).toBe(false);
  expect(await t.models.Supplier.countDocuments({ isDemo: true })).toBe(3);
});

describe('India-wide demo data', () => {
  let seedIndia;
  beforeAll(async () => { ({ seedIndia } = await import('../src/demo/india.js')); });

  test('covers all 28 states and 8 union territories', async () => {
    const { STATES } = await import('../src/geography.js');
    expect(STATES).toHaveLength(36);
    expect(new Set(STATES.map((s) => s.code)).size).toBe(36);
    const { inOperatingArea } = await import('../src/utils/geo.js');
    expect(STATES.flatMap((s) => s.cities).every(inOperatingArea)).toBe(true);
  });

  test('adds vendors, deliveries and ratings that agree with each other, once', async () => {
    const only = ['Lucknow', 'Leh', 'Bengaluru'];
    expect(await seedIndia({ only })).toBe(3);
    expect(await seedIndia({ only })).toBe(0);
    const { Order, Payment, Review, Supplier, TankerBooking } = t.models;
    const lucknow = await Supplier.find({ city: 'Lucknow' }).lean();
    expect(lucknow).toHaveLength(5);
    for (const s of await Supplier.find({ isDemo: true }).lean()) {
      const reviews = await Review.find({ supplier: s._id }).lean();
      expect(s.ratingCount).toBe(reviews.length);
      if (reviews.length) expect(s.ratingAvg).toBeCloseTo(reviews.reduce((n, r) => n + r.rating, 0) / reviews.length, 5);
      for (const r of reviews) expect(await (r.kind === 'order' ? Order : TankerBooking).exists({ _id: r.target, status: 'DELIVERED', customer: r.customer, supplier: s._id })).toBeTruthy();
    }
    const orders = await Order.countDocuments({ supplier: { $in: lucknow.map((s) => s._id) } });
    const bookings = await TankerBooking.countDocuments({ supplier: { $in: lucknow.map((s) => s._id) } });
    expect(await Payment.countDocuments({ supplier: { $in: lucknow.map((s) => s._id) } })).toBe(orders + bookings);

    const at = { lat: 26.8467, lng: 80.9462 };
    const found = (await t.api.get('/api/suppliers').query(at)).body.data;
    expect(found).toHaveLength(5);
    expect(found.every((s) => s.state === 'Uttar Pradesh')).toBe(true);
    const page = (await t.api.get(`/api/suppliers/${found[0]._id}/reviews`)).body;
    expect(page.meta.breakdown.reduce((n, b) => n + b.count, 0)).toBe(found[0].ratingCount);
    expect(page.data.every((r) => r.isDemo)).toBe(true);
    expect((await t.api.get('/api/tankers').query({ ...at, capacity: 5000 })).body.data.length).toBeGreaterThan(0);
  });

  test('sorts by rating and filters by a minimum rating', async () => {
    const at = { lat: 26.8467, lng: 80.9462, limit: 50 };
    const sorted = (await t.api.get('/api/products').query({ ...at, sort: 'rating' })).body.data.map((p) => p.supplier.ratingAvg);
    expect(sorted).toEqual([...sorted].sort((a, b) => b - a));
    const best = Math.max(...sorted);
    const kept = (await t.api.get('/api/products').query({ ...at, minRating: best })).body.data;
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((p) => p.supplier.ratingAvg >= best)).toBe(true);
    const few = (await t.api.get('/api/tankers').query({ lat: at.lat, lng: at.lng, sort: 'rating' })).body.data.map((x) => x.supplier.ratingAvg);
    expect(few).toEqual([...few].sort((a, b) => b - a));
  });

  test('the main demo customer has a delivery waiting to be rated', async () => {
    const login = await t.api.post('/api/auth/login').send({ email: 'customer@demo.local', password: 'DemoPass123' });
    const list = await t.api.get('/api/customer/orders').query({ kind: 'order' }).set('Authorization', `Bearer ${login.body.data.accessToken}`);
    const waiting = list.body.data.find((o) => o.status === 'DELIVERED' && !o.reviewed);
    const rated = await t.api.post(`/api/customer/orders/order/${waiting._id}/review`).set('Authorization', `Bearer ${login.body.data.accessToken}`).send({ rating: 5, comment: 'Prompt' });
    expect(rated.status).toBe(201);
  });
});

describe('running for real', () => {
  test('uploads are kept in the database and served back byte for byte', async () => {
    const { storeFile, readFile } = await import('../src/services/storage.service.js');
    const owner = (await t.customer()).user._id;
    const buffer = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from([0, 255, 128, 10])]);
    const { asset } = await storeFile({ file: { buffer, size: buffer.length, originalname: 'licence.pdf' }, owner, visibility: 'private' });
    expect(asset.storage).toBe('database');
    expect(Buffer.compare(await readFile(asset), buffer)).toBe(0);
    await expect(readFile({ storage: 'disk', key: 'demo.pdf' })).rejects.toMatchObject({ status: 404 });
  });

  test('the first admin comes from settings, once, and only with a strong password', async () => {
    const { ensureFirstAdmin } = await import('../src/services/firstAdmin.js');
    await t.models.User.deleteMany({ role: 'admin' });
    const from = { ADMIN_NAME: 'Owner', ADMIN_EMAIL: 'owner@business.test', ADMIN_PHONE: '9812300011', ADMIN_PASSWORD: 'short1' };
    expect(await ensureFirstAdmin(from)).toBe(false);
    expect(await ensureFirstAdmin({ ...from, ADMIN_PASSWORD: 'LongEnough12345' })).toBe(true);
    expect(await ensureFirstAdmin({ ...from, ADMIN_EMAIL: 'other@business.test', ADMIN_PHONE: '9812300012', ADMIN_PASSWORD: 'LongEnough12345' })).toBe(false);
    expect((await t.api.post('/api/auth/login').send({ email: 'owner@business.test', password: 'LongEnough12345' })).body.data.user.role).toBe('admin');
  });

  test('someone outside every delivery area is pointed to the nearest supplier', async () => {
    const res = await t.api.get('/api/suppliers/nearest').query({ lat: 26.2, lng: 80.5 });
    expect(res.body.data).toMatchObject({ name: 'Lucknow', state: 'Uttar Pradesh' });
    expect(res.body.data.distanceKm).toBeGreaterThan(40);
  });
});

describe('UPI at the door and suppliers added by admins', () => {
  test('the UPI ID is checked, and shown only to the customer of an accepted order', async () => {
    const adm = await t.admin();
    const sup = await t.approvedSupplier(adm);
    expect((await sup.patch('/api/supplier/profile').send({ upiId: 'javascript:alert(1)' })).status).toBe(400);
    expect((await sup.patch('/api/supplier/profile').send({ upiId: 'Water@OkBank' })).body.data.upiId).toBe('water@okbank');
    const card = (await t.api.get(`/api/suppliers/${sup.id}`)).body.data;
    expect(card.upiAtDoor).toBe(true);
    expect(JSON.stringify(card)).not.toContain('water@okbank');
  });

  test('only an admin can add a supplier, who still needs verified documents', async () => {
    const adm = await t.admin();
    const body = t.supplierBody({ businessName: 'Office Added' });
    expect((await (await t.customer()).post('/api/admin/suppliers').send(body)).status).toBe(403);
    const added = await adm.post('/api/admin/suppliers').send(body);
    expect(added.status).toBe(201);
    expect(added.body.data).toMatchObject({ status: 'pending', businessName: 'Office Added' });
    expect((await adm.post(`/api/admin/suppliers/${added.body.data._id}/decision`).send({ status: 'approved' })).status).toBe(409);
    expect((await t.api.post('/api/auth/login').send({ email: body.email, password: body.password })).body.data.user.role).toBe('supplier');
  });
});

test('nobody can change the password of a shared demo login', async () => {
  const { changePassword, login } = await import('../src/services/auth.service.js');
  const credentials = { email: 'customer@demo.local', password: 'DemoPass123' };
  const demo = await t.models.User.findOne({ email: credentials.email });
  await expect(changePassword(demo._id, { currentPassword: credentials.password, newPassword: 'Another-Pass-9' })).rejects.toMatchObject({ status: 403, code: 'DEMO_ACCOUNT' });
  await expect(login(credentials)).resolves.toBeTruthy();
});

test('changing the demo password in the settings changes every demo login, and no real one', async () => {
  const { syncDemoPassword } = await import('../src/demo/seed.js');
  const { hashPassword, login } = await import('../src/services/auth.service.js');
  if (!await t.models.User.exists({ email: 'admin@demo.local' })) await t.models.User.create({ name: 'Demo Admin', email: 'admin@demo.local', phone: '+919000000001', role: 'admin', passwordHash: await hashPassword('DemoPass123') });
  const real = await t.models.User.findOne({ email: { $not: /@demo\.local$/ } }).select('+passwordHash');
  expect(await syncDemoPassword('Changed-Pass-1')).toBe(true);
  expect(await syncDemoPassword('Changed-Pass-1')).toBe(false);
  for (const role of ['customer', 'supplier', 'admin']) {
    await expect(login({ email: `${role}@demo.local`, password: 'Changed-Pass-1' })).resolves.toBeTruthy();
    await expect(login({ email: `${role}@demo.local`, password: 'DemoPass123' })).rejects.toMatchObject({ status: 401 });
  }
  expect((await t.models.User.findById(real._id).select('+passwordHash')).passwordHash).toBe(real.passwordHash);
});

test('one-click demo sign-in works only while the demo is on', async () => {
  const { demoLogin } = await import('../src/services/auth.service.js');
  for (const role of ['customer', 'supplier', 'admin']) expect((await demoLogin(role, true)).user.role).toBe(role);
  await expect(demoLogin('admin', false)).rejects.toMatchObject({ status: 404 });
  expect((await t.api.post('/api/auth/demo').send({ role: 'admin' })).status).toBe(404);
  expect((await t.api.post('/api/auth/demo').send({ role: 'owner' })).status).toBe(400);
});
