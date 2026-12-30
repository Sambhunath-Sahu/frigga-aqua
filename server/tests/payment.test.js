import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import { boot, key } from './helpers/app.js';
import { FAKE } from './helpers/fakes.js';

let t; let adm; let s; let expireUnpaid;
beforeAll(async () => {
  t = await boot(); adm = await t.admin(); s = await t.approvedSupplier(adm);
  ({ expireUnpaid } = await import('../src/services/fulfilment.service.js'));
});
afterAll(() => t.shutdown());

async function unpaidOrder(quantity = 1) {
  const c = await t.customer(); const p = await t.product(s);
  const { order, checkout } = (await t.order(c, p._id, quantity, { paymentMethod: 'online' })).body.data;
  return { c, p, id: order._id, order, checkout };
}
const verify = (c, body) => c.post('/api/customer/payments/verify').send(body);
const orderOf = (id) => t.models.Order.findById(id);
const paymentOf = (id) => t.models.Payment.findOne({ target: id });
const stockOf = async (p) => (await t.models.Product.findById(p._id)).stock;
function webhook(event, entity, { secret = FAKE.webhookSecret, wrap = 'payment' } = {}) {
  const raw = JSON.stringify({ event, payload: { [wrap]: { entity } } });
  const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  return t.api.post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sig).send(raw);
}
const expireNow = () => expireUnpaid(new Date(Date.now() + 16 * 60_000));

describe('checkout', () => {
  test('creates one gateway order, marked test, and hides the unpaid order from the supplier', async () => {
    const { c, id, order, checkout } = await unpaidOrder(2);
    expect(order.status).toBe('PAYMENT_PENDING');
    expect(checkout).toMatchObject({ amountPaise: 14000, mode: 'test', keyId: FAKE.keyId });
    expect(JSON.stringify(checkout)).not.toContain(FAKE.keySecret);
    expect((await s.get('/api/supplier/orders?state=all&limit=100')).body.data.some((o) => o._id === id)).toBe(false);
    const again = await c.post(`/api/customer/orders/order/${id}/pay`);
    expect(again.body.data.gatewayOrderId).toBe(checkout.gatewayOrderId);
  });

  test('a verified payment releases the order to the supplier', async () => {
    const { c, id, checkout } = await unpaidOrder();
    const res = await verify(c, t.gateway.pay(checkout.gatewayOrderId));
    expect(res.body.data).toMatchObject({ status: 'paid', mode: 'test' });
    expect((await orderOf(id)).status).toBe('PENDING');
    expect((await s.get('/api/supplier/orders?state=new&limit=100')).body.data.some((o) => o._id === id)).toBe(true);
  });

  test('an authorized payment is captured, not left to lapse', async () => {
    const { c, id, checkout } = await unpaidOrder();
    const paid = t.gateway.pay(checkout.gatewayOrderId, { status: 'authorized' });
    await verify(c, paid);
    expect(t.gateway.state.payments.get(paid.gatewayPaymentId).status).toBe('captured');
    expect((await orderOf(id)).status).toBe('PENDING');
  });

  test('if the gateway is down, nothing is left half done', async () => {
    const c = await t.customer(); const p = await t.product(s);
    t.gateway.state.down = true;
    const res = await t.order(c, p._id, 2, { paymentMethod: 'online' });
    t.gateway.state.down = false;
    expect(res.status).toBe(502);
    expect(await stockOf(p)).toBe(10);
    expect((await t.models.Order.findOne({ customer: c.user._id })).status).toBe('EXPIRED');
  });
});

describe('payments are never trusted from the browser', () => {
  test('a forged signature is refused', async () => {
    const { c, id, checkout } = await unpaidOrder();
    const res = await verify(c, { ...t.gateway.pay(checkout.gatewayOrderId), signature: 'f'.repeat(64) });
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
    expect((await orderOf(id)).status).toBe('PAYMENT_PENDING');
  });

  test('a real payment for a different amount is refused', async () => {
    const { c, id, checkout } = await unpaidOrder();
    expect((await verify(c, t.gateway.pay(checkout.gatewayOrderId, { amount: 100 }))).body.error.code).toBe('PAYMENT_MISMATCH');
    expect((await orderOf(id)).status).toBe('PAYMENT_PENDING');
  });

  test('a signed but failed payment is refused', async () => {
    const { c, checkout } = await unpaidOrder();
    expect((await verify(c, t.gateway.pay(checkout.gatewayOrderId, { status: 'failed' }))).body.error.code).toBe('PAYMENT_NOT_CAPTURED');
  });

  test('another customer cannot verify it', async () => {
    const { checkout } = await unpaidOrder();
    expect((await verify(await t.customer(), t.gateway.pay(checkout.gatewayOrderId))).status).toBe(404);
  });

  test('a reported failure is recorded and the order can still be paid', async () => {
    const { c, id, checkout } = await unpaidOrder();
    await c.post('/api/customer/payments/failed').send({ gatewayOrderId: checkout.gatewayOrderId, reason: 'Bank declined' });
    expect((await paymentOf(id)).failures[0].reason).toBe('Bank declined');
    expect((await verify(c, t.gateway.pay(checkout.gatewayOrderId))).body.data.status).toBe('paid');
  });
});

describe('webhooks', () => {
  test('settle the order when the browser never returns', async () => {
    const { id, checkout } = await unpaidOrder();
    const paid = t.gateway.pay(checkout.gatewayOrderId);
    expect((await webhook('payment.captured', { id: paid.gatewayPaymentId, order_id: checkout.gatewayOrderId })).status).toBe(200);
    expect((await orderOf(id)).status).toBe('PENDING');
  });

  test('a bad signature is refused', async () => {
    const { id, checkout } = await unpaidOrder();
    const paid = t.gateway.pay(checkout.gatewayOrderId);
    expect((await webhook('payment.captured', { id: paid.gatewayPaymentId, order_id: checkout.gatewayOrderId }, { secret: 'wrong' })).status).toBe(400);
    expect((await orderOf(id)).status).toBe('PAYMENT_PENDING');
  });

  test('callback and repeated webhooks together have exactly one effect', async () => {
    const { c, id, checkout } = await unpaidOrder();
    const paid = t.gateway.pay(checkout.gatewayOrderId);
    const entity = { id: paid.gatewayPaymentId, order_id: checkout.gatewayOrderId };
    await Promise.all([verify(c, paid), webhook('payment.captured', entity), webhook('order.paid', entity), webhook('payment.captured', entity)]);
    const o = await orderOf(id);
    expect(o.history.filter((h) => h.status === 'PENDING')).toHaveLength(1);
    expect((await s.get('/api/notifications?limit=100')).body.data.filter((n) => n.title.includes(o.number))).toHaveLength(1);
  });

  test('payment.failed is logged without closing the order', async () => {
    const { id, checkout } = await unpaidOrder();
    await webhook('payment.failed', { id: 'pay_x', order_id: checkout.gatewayOrderId, error_description: 'Insufficient funds' });
    expect((await paymentOf(id)).failures[0].reason).toBe('Insufficient funds');
    expect((await orderOf(id)).status).toBe('PAYMENT_PENDING');
  });
});

describe('expiry', () => {
  test('an unpaid order closes and returns its stock', async () => {
    const { id, p } = await unpaidOrder(4);
    expect(await stockOf(p)).toBe(6);
    await expireNow();
    expect((await orderOf(id)).status).toBe('EXPIRED');
    expect(await stockOf(p)).toBe(10);
  });

  test('a payment whose callback and webhook were both lost is found before expiry', async () => {
    const { id, checkout } = await unpaidOrder();
    t.gateway.pay(checkout.gatewayOrderId);
    await expireNow();
    expect((await orderOf(id)).status).toBe('PENDING');
  });

  test('money that arrives after expiry is refunded', async () => {
    const { id, checkout } = await unpaidOrder();
    await expireNow();
    const paid = t.gateway.pay(checkout.gatewayOrderId);
    await webhook('payment.captured', { id: paid.gatewayPaymentId, order_id: checkout.gatewayOrderId });
    expect((await orderOf(id)).status).toBe('EXPIRED');
    expect((await paymentOf(id)).status).toBe('refunded');
  });
});

describe('refunds', () => {
  async function paidOrder() {
    const o = await unpaidOrder();
    await verify(o.c, t.gateway.pay(o.checkout.gatewayOrderId));
    return o;
  }

  test('cancelling a paid order refunds it once, in full', async () => {
    const { c, id } = await paidOrder(); const before = t.gateway.state.refunds.length;
    await c.post(`/api/customer/orders/order/${id}/cancel`).send({});
    expect((await paymentOf(id)).status).toBe('refunded');
    expect(t.gateway.state.refunds.slice(before)).toEqual([expect.objectContaining({ amount: 7000 })]);
  });

  test('a rejected tanker booking is refunded', async () => {
    const tk = await t.verifiedTanker(adm, s); const c = await t.customer();
    const { order, checkout } = (await t.book(c, tk._id, { paymentMethod: 'online' })).body.data;
    await verify(c, t.gateway.pay(checkout.gatewayOrderId));
    await t.step(s, 'booking', order._id, 'REJECTED', { reason: 'Vehicle breakdown' });
    expect((await paymentOf(order._id)).status).toBe('refunded');
  });

  test('a failed refund is visible to admins, who can retry it without paying twice', async () => {
    const { c, id } = await paidOrder();
    t.gateway.state.failRefunds = true;
    await c.post(`/api/customer/orders/order/${id}/cancel`).send({});
    t.gateway.state.failRefunds = false;
    const p = await paymentOf(id);
    expect(p.status).toBe('refund_failed');
    expect(p.refund.error).toMatch(/balance/);
    const results = await Promise.all([1, 2, 3].map(() => adm.post(`/api/admin/payments/${p._id}/refund`).send({})));
    expect(results.some((r) => r.status === 200)).toBe(true);
    expect(t.gateway.state.refunds.filter((r) => r.payment_id === p.gatewayPaymentId)).toHaveLength(1);
  });

  test('an active order cannot be refunded without cancelling it', async () => {
    const { id } = await paidOrder();
    expect((await adm.post(`/api/admin/payments/${(await paymentOf(id))._id}/refund`).send({})).body.error.code).toBe('ORDER_ACTIVE');
  });
});

test('an idempotent retry of an online order returns the same checkout', async () => {
  const c = await t.customer(); const p = await t.product(s);
  await c.put('/api/customer/cart/items').send({ productId: p._id, quantity: 1 });
  const body = { addressId: c.addressId, paymentMethod: 'online', expectedTotalPaise: 7000, idempotencyKey: key() };
  const a = await c.post('/api/customer/orders').send(body);
  const b = await c.post('/api/customer/orders').send(body);
  expect(b.body.data.checkout.gatewayOrderId).toBe(a.body.data.checkout.gatewayOrderId);
});
