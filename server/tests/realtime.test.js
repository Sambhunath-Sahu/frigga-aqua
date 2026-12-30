import http from 'node:http';
import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { io as connect } from 'socket.io-client';
import { boot } from './helpers/app.js';

let t; let adm; let s; let c; let url; let close; const sockets = [];
beforeAll(async () => {
  t = await boot();
  const { attachSocket, closeSocket } = await import('../src/realtime/socket.js');
  const server = http.createServer(t.app);
  attachSocket(server);
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  url = `http://127.0.0.1:${server.address().port}`;
  close = closeSocket;
  adm = await t.admin(); s = await t.approvedSupplier(adm); c = await t.customer();
});
afterAll(async () => { sockets.forEach((x) => x.close()); await close(); await t.shutdown(); });

function open(token) {
  const socket = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false });
  sockets.push(socket);
  const events = [];
  socket.onAny((name, data) => events.push({ name, ...data }));
  return new Promise((resolve, reject) => {
    socket.on('connect', () => resolve({ socket, events, wait: async (test_) => {
      for (let i = 0; i < 100; i += 1) {
        const hit = events.find(test_);
        if (hit) return hit;
        await new Promise((r) => { setTimeout(r, 20); });
      }
      throw new Error(`Event never arrived. Saw: ${JSON.stringify(events)}`);
    } }));
    socket.on('connect_error', reject);
  });
}

test('a socket without a valid token is refused', async () => {
  await expect(open('nonsense')).rejects.toThrow('UNAUTHORIZED');
  await expect(open(undefined)).rejects.toThrow('UNAUTHORIZED');
});

test('an order reaches the supplier, admin and customer live, and nobody else', async () => {
  const [sup, cus, ad, stranger] = await Promise.all([open(s.token), open(c.token), open(adm.token), open((await t.customer()).token)]);
  const rival = await open((await t.pendingSupplier()).token);
  const { _id: id } = (await t.order(c, (await t.product(s))._id)).body.data.order;

  const event = await sup.wait((e) => e.name === 'order:new' && e.id === id);
  expect(Object.keys(event).sort()).toEqual(['id', 'kind', 'name', 'number', 'status']); // no customer details on the wire
  await ad.wait((e) => e.name === 'order:new' && e.id === id);
  await t.step(s, 'order', id, 'ACCEPTED');
  await cus.wait((e) => e.name === 'order:updated' && e.status === 'ACCEPTED');
  await c.post(`/api/customer/orders/order/${id}/cancel`).send({});
  await sup.wait((e) => e.name === 'order:updated' && e.status === 'CANCELLED');
  expect(stranger.events).toEqual([]);
  expect(rival.events).toEqual([]);
});

test('deactivating an account closes its open socket', async () => {
  const victim = await t.customer();
  const { socket } = await open(victim.token);
  const closed = new Promise((r) => { socket.on('disconnect', r); });
  await adm.patch(`/api/admin/customers/${victim.user._id}`).send({ isActive: false });
  await closed;
  expect(socket.connected).toBe(false);
});
