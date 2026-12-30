// Local stand-ins for third parties. They speak real HTTP, so our gateway code runs unmodified.
import http from 'node:http';
import crypto from 'node:crypto';

export const FAKE = { keyId: 'rzp_test_fakekey', keySecret: 'fake_key_secret_for_tests', webhookSecret: 'fake_webhook_secret_for_tests' };

export function startFakeRazorpay(port = 0) {
  const state = { orders: new Map(), payments: new Map(), refunds: [], failRefunds: false, down: false };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
    const fail = (description) => send(400, { error: { description } });
    if (req.url.startsWith('/v1/_pay/')) { // test-only: plays the customer finishing Razorpay Checkout
      const p = pay(req.url.split('/').pop());
      return send(200, { razorpay_order_id: p.gatewayOrderId, razorpay_payment_id: p.gatewayPaymentId, razorpay_signature: p.signature });
    }
    const auth = `Basic ${Buffer.from(`${FAKE.keyId}:${FAKE.keySecret}`).toString('base64')}`;
    if (state.down) return send(503, {});
    if (req.headers.authorization !== auth) return send(401, { error: { description: 'Authentication failed' } });
    const [, , a, id, action] = req.url.split('/'); // /v1/<a>/<id>/<action>
    if (req.method === 'POST' && a === 'orders') {
      const order = { id: `order_${crypto.randomBytes(7).toString('hex')}`, status: 'created', ...body };
      state.orders.set(order.id, order);
      return send(200, order);
    }
    if (a === 'orders' && action === 'payments') return send(200, { items: [...state.payments.values()].filter((p) => p.order_id === id) });
    const payment = state.payments.get(id);
    if (!payment) return fail('The id provided does not exist');
    if (action === 'capture') {
      if (payment.status !== 'authorized') return fail('This payment has already been captured');
      payment.status = 'captured';
      return send(200, payment);
    }
    if (action === 'refund') {
      if (state.failRefunds) return fail('Your account does not have enough balance to carry out the refund operation');
      payment.amount_refunded += body.amount;
      const refund = { id: `rfnd_${crypto.randomBytes(7).toString('hex')}`, payment_id: id, amount: body.amount, status: 'processed' };
      state.refunds.push(refund);
      return send(200, refund);
    }
    return send(200, payment);
  });
  /** Simulates the customer paying in Razorpay Checkout. Returns what the browser callback receives. */
  const pay = (orderId, { status = 'captured', amount } = {}) => {
    const order = state.orders.get(orderId);
    const id = `pay_${crypto.randomBytes(7).toString('hex')}`;
    state.payments.set(id, { id, order_id: orderId, amount: amount ?? order.amount, currency: 'INR', status, amount_refunded: 0 });
    const signature = crypto.createHmac('sha256', FAKE.keySecret).update(`${orderId}|${id}`).digest('hex');
    return { gatewayOrderId: orderId, gatewayPaymentId: id, signature };
  };
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/v1`, state, pay, close: () => server.close() }));
  });
}

export function startFakeGeocoder(port = 0) {
  const PLACES = { whitefield: [12.9698, 77.75], hsr: [12.9121, 77.6446], koramangala: [12.9352, 77.6245] };
  const seen = [];
  const server = http.createServer((req, res) => {
    const q = new URL(req.url, 'http://x').searchParams.get('q');
    seen.push(q);
    const hit = Object.entries(PLACES).find(([k]) => q.includes(k));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(hit ? [{ display_name: `${q} (test geocoder)`, lat: String(hit[1][0]), lon: String(hit[1][1]) }] : []));
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, seen, close: () => server.close() }));
  });
}
