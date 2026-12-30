import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { startFakeGeocoder, startFakeRazorpay } from './fakes.js';

export const HSR = { lat: 12.9121, lng: 77.6446 };
export const WHITEFIELD = { lat: 12.9698, lng: 77.75 };
export const PDF = Buffer.from('%PDF-1.4\n% test document\n');
export const PASSWORD = 'Passw0rd123';
export const key = () => crypto.randomUUID();

/** Boots the real app on its own database. Only third-party HTTP endpoints and SMTP are stand-ins. */
export async function boot() {
  const gateway = await startFakeRazorpay();
  const geocoder = await startFakeGeocoder();
  process.env.RAZORPAY_API_BASE = gateway.url;
  process.env.GEOCODER_URL = geocoder.url;
  const { createApp } = await import('../../src/app.js');
  const { connectDb, syncIndexes } = await import('../../src/config/db.js');
  const { setTransport } = await import('../../src/services/email.service.js');
  const { flushEmails } = await import('../../src/services/notification.service.js');
  const models = await import('../../src/models/index.js');
  const { hashPassword } = await import('../../src/services/auth.service.js');

  const outbox = [];
  const mail = { fail: false };
  setTransport({ sendMail: async (m) => { if (mail.fail) throw new Error('mailbox unavailable'); outbox.push(m); } });

  const uri = new URL(process.env.MONGODB_URI);
  uri.pathname = `/t_${crypto.randomBytes(5).toString('hex')}`;
  await connectDb(uri.toString());
  await syncIndexes();
  const app = createApp();
  const api = request(app);

  let n = 0;
  const phone = () => `9${String(100000000 + Math.floor(Math.random() * 1e6) * 100 + (n += 1)).slice(0, 9)}`;
  const as = (token) => Object.fromEntries(['get', 'post', 'put', 'patch', 'delete'].map((m) => [m, (url) => api[m](url).set('Authorization', `Bearer ${token}`)]));

  const customer = async (at = HSR) => {
    const email = `c${key()}@test.dev`;
    const res = await api.post('/api/auth/register').send({ name: 'Asha Rao', email, phone: phone(), password: PASSWORD });
    const client = as(res.body.data.accessToken);
    const addr = await client.post('/api/customer/addresses').send({ label: 'Home', line1: '12 Test Street', locality: 'HSR Layout', city: 'Bengaluru', state: 'Karnataka', pincode: '560102', ...at });
    return { ...client, email, user: res.body.data.user, token: res.body.data.accessToken, addressId: addr.body.data[0]._id };
  };
  const admin = async () => {
    const email = `a${key()}@test.dev`;
    await models.User.create({ name: 'Admin', email, phone: `+91${phone()}`, role: 'admin', passwordHash: await hashPassword(PASSWORD) });
    const res = await api.post('/api/auth/login').send({ email, password: PASSWORD });
    return { ...as(res.body.data.accessToken), user: res.body.data.user, token: res.body.data.accessToken };
  };
  const supplierBody = (over = {}) => ({
    ownerName: 'Ravi Kumar', businessName: 'Test Water Co', email: `s${key()}@test.dev`, phone: phone(), password: PASSWORD, address: '1 Depot Road, Bengaluru',
    locality: 'HSR Layout', city: 'Bengaluru', state: 'Karnataka', businessType: 'individual', services: { drinkingWater: true, tankerWater: true }, serviceRadiusKm: 8, lat: 12.915, lng: 77.638, ...over,
  });
  const pendingSupplier = async (over) => {
    const body = supplierBody(over);
    const res = await api.post('/api/auth/register-supplier').send(body);
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    const client = as(res.body.data.accessToken);
    const profile = (await client.get('/api/supplier/profile')).body.data;
    return { ...client, email: body.email, token: res.body.data.accessToken, id: profile._id, user: res.body.data.user };
  };
  const inYear = () => new Date(Date.now() + 365 * 86400_000).toISOString();
  const attach = (client, url, type, expiresAt = inYear()) => client.post(url).field('type', type).field('expiresAt', expiresAt).attach('file', PDF, 'doc.pdf');

  /** Takes a supplier through the real onboarding: upload, admin review, approval. */
  const approvedSupplier = async (adm, over) => {
    const s = await pendingSupplier(over);
    for (const t of ['identity_proof', 'business_registration', 'fssai_licence']) await attach(s, '/api/supplier/documents', t);
    const { documents } = (await adm.get(`/api/admin/suppliers/${s.id}`)).body.data;
    for (const d of documents) await adm.post(`/api/admin/suppliers/${s.id}/documents/${d._id}`).send({ status: 'verified' });
    const res = await adm.post(`/api/admin/suppliers/${s.id}/decision`).send({ status: 'approved' });
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    s.driverId = (await s.post('/api/supplier/drivers').send({ name: 'Driver One', phone: '9876543210' })).body.data[0]._id;
    return s;
  };
  let plate = 1000;
  const tankerBody = (over = {}) => ({
    registrationNumber: `KA 01 AB ${plate += 1}`, capacityLitres: 5000, waterSource: 'borewell', waterSourceDetails: 'Own borewell at the depot',
    usages: ['domestic', 'gardening'], basePricePaise: 90000, includedKm: 5, perKmPaise: 5000, serviceRadiusKm: 8, tripMinutes: 120, hours: { from: 0, to: 24 }, ...over,
  });
  const verifiedTanker = async (adm, s, over) => {
    const t = (await s.post('/api/supplier/tankers').send(tankerBody(over))).body.data;
    let docs;
    for (const type of ['vehicle_rc', 'tanker_registration']) docs = (await attach(s, `/api/supplier/tankers/${t._id}/documents`, type)).body.data.documents;
    for (const d of docs) await adm.post(`/api/admin/tankers/${t._id}/documents/${d._id}`).send({ status: 'verified' });
    const res = await adm.post(`/api/admin/tankers/${t._id}/decision`).send({ status: 'verified' });
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    return res.body.data;
  };
  const product = async (s, over = {}) => (await s.post('/api/supplier/products').send({ name: 'Water can', size: '20L', pricePaise: 7000, stock: 10, ...over })).body.data;
  const order = async (c, productId, quantity = 1, over = {}) => {
    const cart = (await c.put('/api/customer/cart/items').send({ productId, quantity, replaceCart: true })).body.data;
    return c.post('/api/customer/orders').send({ addressId: c.addressId, paymentMethod: 'cod', expectedTotalPaise: cart?.totalPaise ?? 0, idempotencyKey: key(), ...over });
  };
  const book = (c, tankerId, over = {}) => c.post('/api/customer/bookings').send({
    tankerId, addressId: c.addressId, usage: 'domestic', paymentMethod: 'cod', expectedTotalPaise: 90000, acknowledgeNonPotable: true, idempotencyKey: key(), ...over,
  });
  const step = (s, kind, id, status, extra) => s.post(`/api/supplier/orders/${kind}/${id}/status`).send({ status, driverId: s.driverId, ...extra });

  const shutdown = async () => {
    await flushEmails();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    gateway.close();
    geocoder.close();
  };
  return { app, api, as, models, gateway, geocoder, outbox, mail, flushEmails, customer, admin, supplierBody, pendingSupplier, approvedSupplier, tankerBody, verifiedTanker, product, order, book, step, attach, phone, shutdown };
}
