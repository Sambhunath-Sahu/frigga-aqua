import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import { boot, PASSWORD } from './helpers/app.js';

let t;
beforeAll(async () => { t = await boot(); });
afterAll(() => t.shutdown());

const register = (over = {}) => t.api.post('/api/auth/register').send({ name: 'Asha Rao', email: `${crypto.randomUUID()}@test.dev`, phone: t.phone(), password: PASSWORD, ...over });
const cookieOf = (res) => res.headers['set-cookie'][0].split(';')[0];
const refresh = (cookie) => t.api.post('/api/auth/refresh').set('Cookie', cookie).set('X-Requested-With', 'FriggaAqua');

describe('registration', () => {
  test('creates a customer, normalises the phone and never returns the password hash', async () => {
    const phone = t.phone();
    const res = await register({ email: 'Mixed.Case@Test.dev', phone: `+91 ${phone}`, role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ email: 'mixed.case@test.dev', phone: `+91${phone}`, role: 'customer' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|refreshToken/);
    const stored = await t.models.User.findOne({ email: 'mixed.case@test.dev' }).select('+passwordHash');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  test('creates a supplier as pending, not publicly visible', async () => {
    const s = await t.pendingSupplier();
    const profile = await s.get('/api/supplier/profile');
    expect(profile.body.data).toMatchObject({ status: 'pending', location: { coordinates: [77.638, 12.915] } });
    expect((await t.api.get(`/api/suppliers/${s.id}`)).status).toBe(404);
  });

  test('takes a supplier from any Indian state, and refuses one abroad or with an unknown state', async () => {
    const send = (over) => t.api.post('/api/auth/register-supplier').send(t.supplierBody(over));
    expect((await send({ lat: 26.1445, lng: 91.7362, city: 'Guwahati', state: 'Assam', locality: 'Dispur' })).status).toBe(201);
    const abroad = await send({ lat: 51.5, lng: -0.12 });
    expect(abroad.status).toBe(400);
    expect(abroad.body.error.message).toMatch(/within India/);
    expect((await send({ state: 'Atlantis' })).status).toBe(400);
  });

  test.each([['email', 'dup@test.dev', undefined], ['phone', undefined, '9812345678']])('refuses a duplicate %s', async (_, email, phone) => {
    const same = { ...(email && { email }), ...(phone && { phone }) };
    expect((await register(same)).status).toBe(201);
    const res = await register(same);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_ACCOUNT');
  });

  test.each([['short', 'Ab1'], ['no number', 'abcdefghij'], ['over 72 bytes', `a1${'x'.repeat(80)}`]])('refuses a weak password: %s', async (_, password) => {
    expect((await register({ password })).status).toBe(400);
  });
});

describe('login', () => {
  test('works with the right password', async () => {
    const c = await t.customer();
    const res = await t.api.post('/api/auth/login').send({ email: c.email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
  });

  test('gives the same answer for a wrong password and an unknown account', async () => {
    const c = await t.customer();
    const wrong = await t.api.post('/api/auth/login').send({ email: c.email, password: 'Wrong12345' });
    const unknown = await t.api.post('/api/auth/login').send({ email: 'nobody@test.dev', password: 'Wrong12345' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  test('is not fooled by a NoSQL operator', async () => {
    const res = await t.api.post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
  });
});

describe('access control', () => {
  test.each(['/api/customer/cart', '/api/supplier/overview', '/api/admin/overview', '/api/notifications'])('%s needs sign-in', async (url) => {
    expect((await t.api.get(url)).status).toBe(401);
  });

  test('roles cannot reach each other', async () => {
    const [c, s] = [await t.customer(), await t.pendingSupplier()];
    expect((await c.get('/api/admin/overview')).status).toBe(403);
    expect((await c.get('/api/supplier/overview')).status).toBe(403);
    expect((await s.get('/api/admin/overview')).status).toBe(403);
    expect((await s.get('/api/customer/cart')).status).toBe(403);
  });

  test('a tampered token is refused', async () => {
    const c = await t.customer();
    const [h, , sig] = c.token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: c.user._id, v: 0, role: 'admin' })).toString('base64url');
    expect((await t.as(`${h}.${forged}.${sig}`).get('/api/auth/me')).status).toBe(401);
  });
});

describe('sessions', () => {
  test('refresh rotates the token, and replaying an old one later revokes the whole session', async () => {
    const first = cookieOf(await register());
    const second = cookieOf(await refresh(first));
    expect(second).not.toBe(first);
    const hash = crypto.createHash('sha256').update(first.split('=')[1]).digest('hex');
    await t.models.RefreshToken.updateOne({ tokenHash: hash }, { usedAt: new Date(Date.now() - 60_000) });
    expect((await refresh(first)).body.error.code).toBe('SESSION_REVOKED');
    expect((await refresh(second)).status).toBe(401);
  });

  test('refresh needs the app header, which a cross-site form cannot send', async () => {
    const cookie = cookieOf(await register());
    expect((await t.api.post('/api/auth/refresh').set('Cookie', cookie)).body.error.code).toBe('CSRF_CHECK_FAILED');
  });

  test('logout ends the session', async () => {
    const cookie = cookieOf(await register());
    await t.api.post('/api/auth/logout').set('Cookie', cookie).set('X-Requested-With', 'FriggaAqua');
    expect((await refresh(cookie)).status).toBe(401);
  });
});

describe('email links', () => {
  const linkToken = (email) => t.outbox.filter((m) => m.to === email).at(-1).text.match(/token=([\w-]+)/)[1];

  test('verification works once', async () => {
    const c = await t.customer();
    const token = linkToken(c.email);
    expect((await t.api.post('/api/auth/verify-email').send({ token })).status).toBe(200);
    expect((await c.get('/api/auth/me')).body.data.emailVerified).toBe(true);
    expect((await t.api.post('/api/auth/verify-email').send({ token })).status).toBe(400);
  });

  test('password reset signs out every device and the link works once', async () => {
    const c = await t.customer();
    expect((await t.api.post('/api/auth/forgot-password').send({ email: c.email })).status).toBe(200);
    for (let i = 0; i < 50 && !t.outbox.some((m) => m.to === c.email && /reset/i.test(m.subject)); i += 1) await new Promise((r) => { setTimeout(r, 20); });
    const token = linkToken(c.email);
    expect((await t.api.post('/api/auth/reset-password').send({ token, password: 'NewPassw0rd' })).status).toBe(200);
    expect((await c.get('/api/auth/me')).status).toBe(401);
    expect((await t.api.post('/api/auth/login').send({ email: c.email, password: 'NewPassw0rd' })).status).toBe(200);
    expect((await t.api.post('/api/auth/reset-password').send({ token, password: 'Another1Pass' })).status).toBe(400);
  });

  test('forgot password does not reveal whether an account exists', async () => {
    const res = await t.api.post('/api/auth/forgot-password').send({ email: 'ghost@test.dev' });
    expect(res.status).toBe(200);
    expect(res.body.data.message).toMatch(/If that email/);
  });
});
