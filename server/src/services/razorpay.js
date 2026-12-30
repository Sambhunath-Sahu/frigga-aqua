import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';
import { hmacHex, safeEqual } from '../utils/crypto.js';

async function call(method, path, body) {
  if (!env.paymentsConfigured) throw new AppError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payment is not available right now');
  let res;
  try {
    res = await fetch(`${env.RAZORPAY_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    logger.error({ err: err.message, path }, 'Razorpay unreachable');
    throw new AppError(502, 'GATEWAY_ERROR', 'The payment gateway is not responding. Please try again.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    logger.error({ status: res.status, reason: json.error?.description, path }, 'Razorpay request rejected');
    throw new AppError(502, 'GATEWAY_ERROR', json.error?.description ?? 'The payment gateway rejected the request');
  }
  return json;
}

export const razorpay = {
  createOrder: ({ amountPaise, receipt, notes }) => call('POST', '/orders', { amount: amountPaise, currency: 'INR', receipt, notes }),
  fetchPayment: (id) => call('GET', `/payments/${encodeURIComponent(id)}`),
  orderPayments: (orderId) => call('GET', `/orders/${encodeURIComponent(orderId)}/payments`),
  capture: (id, amountPaise) => call('POST', `/payments/${encodeURIComponent(id)}/capture`, { amount: amountPaise, currency: 'INR' }),
  refund: (id, amountPaise, notes) => call('POST', `/payments/${encodeURIComponent(id)}/refund`, { amount: amountPaise, notes }),
};

export const checkoutSignatureValid = ({ orderId, paymentId, signature }) =>
  safeEqual(hmacHex(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature);

/** Must be given the raw request bytes. Re-serialised JSON will not match the signature. */
export const webhookSignatureValid = (rawBody, signature) =>
  Boolean(signature) && safeEqual(hmacHex(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);
