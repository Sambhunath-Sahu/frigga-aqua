import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { boot } from './helpers/app.js';

let t;
beforeAll(async () => { process.env.RATE_LIMIT_ENABLED = 'true'; process.env.TRUST_PROXY_HOPS = '1'; t = await boot(); });
afterAll(() => t.shutdown());
const attempt = (email, ip) => t.api.post('/api/auth/login').set('X-Forwarded-For', ip).send({ email, password: 'Wrong12345' });

test('repeated wrong passwords from one address are blocked, without locking out other people', async () => {
  for (let i = 0; i < 10; i += 1) expect((await attempt('victim@test.dev', '10.0.0.1')).status).toBe(401);
  expect((await attempt('victim@test.dev', '10.0.0.1')).body.error.code).toBe('RATE_LIMITED');
  expect((await attempt('other@test.dev', '10.0.0.1')).status).toBe(401);
});

test('forging a new address on every try does not get around the limit on an account', async () => {
  const statuses = [];
  for (let i = 0; i < 35; i += 1) statuses.push((await attempt('target@test.dev', `10.1.0.${i}`)).status);
  expect(statuses.indexOf(429)).toBe(30);
});

test('API responses are never cacheable by the CDN in front', async () => {
  for (const url of ['/api/config', '/api/health', '/api/customer/cart']) expect((await t.api.get(url)).headers['cache-control']).toBe('no-store');
});
