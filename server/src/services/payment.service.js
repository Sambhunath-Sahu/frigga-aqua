import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { inTransaction } from '../config/db.js';
import { FAILED_STATUSES, ORDER_STATUS as S } from '../constants.js';
import { Order, Payment, TankerBooking } from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { announceNew } from './announce.js';
import { notify, notifyAdmins } from './notification.service.js';
import { checkoutSignatureValid, razorpay } from './razorpay.js';

export const modelFor = (kind) => (kind === 'order' ? Order : TankerBooking);

/** Everything the browser needs to open Razorpay Checkout. The key id is public, the secret never leaves here. */
export const checkoutPayload = (payment, user) => ({
  keyId: env.RAZORPAY_KEY_ID, gatewayOrderId: payment.gatewayOrderId, amountPaise: payment.amountPaise, currency: 'INR',
  mode: payment.mode, targetNumber: payment.targetNumber, prefill: { name: user.name, email: user.email, contact: user.phone },
});

/** Creates the Razorpay order for a payment once. Later calls reuse it, so a retry cannot open a second charge. */
export async function openCheckout(payment, user) {
  if (payment.status !== 'created') throw conflict('This order is no longer awaiting payment', 'NOT_PAYABLE');
  if (!payment.gatewayOrderId) {
    const order = await razorpay.createOrder({
      amountPaise: payment.amountPaise, receipt: payment.targetNumber, notes: { kind: payment.kind, number: payment.targetNumber },
    });
    await Payment.updateOne({ _id: payment._id, gatewayOrderId: { $exists: false } }, { gatewayOrderId: order.id });
    payment.gatewayOrderId = (await Payment.findById(payment._id).lean()).gatewayOrderId;
  }
  return checkoutPayload(payment, user);
}

/**
 * Settles a payment. Called from the browser callback, the webhook and the reconciler, in any order and
 * any number of times. Only the call that moves the status away from "created" has any effect.
 */
async function settle(payment, gatewayPaymentId) {
  let released = null;
  const changed = await inTransaction(async (session) => {
    released = null;
    const paid = await Payment.findOneAndUpdate(
      { _id: payment._id, status: { $in: ['created', 'expired'] } },
      { status: 'paid', gatewayPaymentId, paidAt: new Date() }, { returnDocument: 'after', session },
    );
    if (!paid) return false;
    released = await modelFor(payment.kind).findOneAndUpdate(
      { _id: payment.target, status: S.PAYMENT_PENDING },
      { $set: { status: S.PENDING }, $unset: { paymentExpiresAt: 1 }, $push: { history: { status: S.PENDING, by: 'system', note: 'Payment verified' } } },
      { returnDocument: 'after', session },
    );
    return true;
  });
  if (!changed) return;
  if (released) await announceNew(payment.kind, released);
  else await requestRefund(payment._id, 'Payment arrived after the order had closed');
}

/** Confirms with Razorpay that the money was really captured for this order and amount, then settles. */
async function confirmWithGateway(payment, gatewayPaymentId) {
  let remote = await razorpay.fetchPayment(gatewayPaymentId);
  if (remote.order_id !== payment.gatewayOrderId || remote.amount !== payment.amountPaise || remote.currency !== 'INR') {
    logger.error({ payment: payment.id }, 'Gateway payment does not match our record');
    throw badRequest('Payment details do not match this order', 'PAYMENT_MISMATCH');
  }
  if (remote.status === 'authorized') {
    // The webhook and the browser callback can both get here. If the other one captured first, that is fine.
    remote = await razorpay.capture(gatewayPaymentId, payment.amountPaise).catch(() => razorpay.fetchPayment(gatewayPaymentId));
  }
  if (remote.status !== 'captured') throw conflict('This payment has not been completed', 'PAYMENT_NOT_CAPTURED');
  await settle(payment, gatewayPaymentId);
}

export async function verifyCheckout(userId, { gatewayOrderId, gatewayPaymentId, signature }) {
  const payment = await Payment.findOne({ gatewayOrderId, customer: userId });
  if (!payment) throw notFound('Payment');
  if (!checkoutSignatureValid({ orderId: payment.gatewayOrderId, paymentId: gatewayPaymentId, signature })) {
    logger.warn({ payment: payment.id }, 'Rejected a payment callback with a bad signature');
    throw badRequest('Payment could not be verified', 'INVALID_SIGNATURE');
  }
  if (payment.status === 'created' || payment.status === 'expired') await confirmWithGateway(payment, gatewayPaymentId);
  return Payment.findById(payment._id).lean();
}

export async function recordFailure(filter, { paymentId, reason }) {
  await Payment.updateOne(
    { ...filter, status: 'created', 'failures.paymentId': { $ne: paymentId ?? 'client' } },
    { $push: { failures: { paymentId: paymentId ?? 'client', reason: String(reason ?? 'Payment failed').slice(0, 300) } } },
  );
}

/** Handles a webhook whose signature has already been checked. Safe to receive twice or out of order. */
export async function handleWebhook(event) {
  const entity = event.payload?.payment?.entity;
  switch (event.event) {
    case 'payment.authorized':
    case 'payment.captured':
    case 'order.paid': {
      const payment = await Payment.findOne({ gatewayOrderId: entity?.order_id });
      if (!payment) return logger.warn({ event: event.event }, 'Webhook for an unknown payment');
      if (['created', 'expired'].includes(payment.status)) await confirmWithGateway(payment, entity.id);
      return undefined;
    }
    case 'payment.failed':
      return recordFailure({ gatewayOrderId: entity?.order_id }, { paymentId: entity?.id, reason: entity?.error_description });
    case 'refund.processed':
      return completeRefund({ gatewayPaymentId: event.payload.refund.entity.payment_id }, event.payload.refund.entity.id);
    case 'refund.failed':
      return failRefund({ gatewayPaymentId: event.payload.refund.entity.payment_id }, 'The gateway reported that the refund failed');
    default:
      return undefined;
  }
}

async function completeRefund(filter, refundId) {
  const p = await Payment.findOneAndUpdate(
    { ...filter, status: { $in: ['refund_pending', 'refund_failed'] } },
    { status: 'refunded', 'refund.id': refundId, 'refund.completedAt': new Date(), $unset: { 'refund.error': 1 } }, { returnDocument: 'after' },
  );
  if (!p) return;
  await modelFor(p.kind).updateOne({ _id: p.target }, { refundedAt: new Date() }); // keeps refunds out of revenue
  await notify(p.customer, {
    type: 'refund', title: `Refund processed for ${p.targetNumber}`, email: true, link: `/orders/${p.kind}/${p.target}`,
    body: `${p.mode === 'test' ? '[Test transaction] ' : ''}₹${(p.amountPaise / 100).toFixed(2)} has been refunded to your original payment method. Banks can take a few working days to show it.`,
  });
}

async function failRefund(filter, error) {
  const p = await Payment.findOneAndUpdate({ ...filter, status: 'refund_pending' }, { status: 'refund_failed', 'refund.error': error }, { returnDocument: 'after' });
  if (p) {
    await notifyAdmins({ type: 'alert', title: `Refund failed for ${p.targetNumber}`, body: error, link: '/admin/payments', email: true });
  }
}

/** Refunds in full. The status change is the lock, so two callers cannot refund the same payment twice. */
export async function requestRefund(paymentId, reason) {
  const p = await Payment.findOneAndUpdate(
    { _id: paymentId, status: { $in: ['paid', 'refund_failed'] } },
    { status: 'refund_pending', 'refund.reason': reason, 'refund.requestedAt': new Date() }, { returnDocument: 'after' },
  );
  if (!p) return null;
  try {
    // An earlier attempt may have reached Razorpay even though we never saw the reply.
    const remote = await razorpay.fetchPayment(p.gatewayPaymentId);
    if (remote.amount_refunded >= p.amountPaise) {
      await completeRefund({ _id: p._id }, p.refund?.id);
    } else {
      const refund = await razorpay.refund(p.gatewayPaymentId, p.amountPaise, { reason, number: p.targetNumber });
      await Payment.updateOne({ _id: p._id }, { 'refund.id': refund.id });
      if (refund.status === 'processed') await completeRefund({ _id: p._id }, refund.id);
    }
  } catch (err) {
    await failRefund({ _id: p._id }, err.message);
  }
  return Payment.findById(p._id).lean();
}

/** Called after an order closes without delivery. */
export async function settleClosedPayment(doc) {
  if (!FAILED_STATUSES.includes(doc.status)) return;
  await Payment.updateOne({ target: doc._id, status: 'cod_due' }, { status: 'cod_cancelled' });
  await Payment.updateOne({ target: doc._id, status: 'created' }, { status: 'expired' });
  const paid = await Payment.findOne({ target: doc._id, status: 'paid' });
  if (paid) await requestRefund(paid._id, doc.closeReason || 'Order closed');
}

/** Asks Razorpay whether an unpaid order was paid after all, in case both callback and webhook were lost. */
export async function reconcile(payment) {
  if (!payment.gatewayOrderId || !env.paymentsConfigured) return false;
  const { items = [] } = await razorpay.orderPayments(payment.gatewayOrderId);
  const captured = items.find((i) => i.status === 'captured');
  if (!captured) return false;
  await confirmWithGateway(payment, captured.id);
  return true;
}

