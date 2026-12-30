import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { inTransaction } from '../config/db.js';
import { CLOSED_STATUSES, FAILED_STATUSES, ORDER_STATUS as S, PAYMENT_WINDOW_MINUTES, TRANSITIONS } from '../constants.js';
import { Cart, Order, Payment, Product, Supplier, Tanker, TankerSlot } from '../models/index.js';
import { badRequest, conflict, forbidden, isDuplicateKey, notFound } from '../utils/errors.js';
import { referenceNo } from '../utils/crypto.js';
import { estimateEta, round1 } from '../utils/geo.js';
import { isBookable, isPotable } from './compliance.service.js';
import { bucketsFor, priceTanker, resolveStart, tankerEta, tankerWindow, withinHours, withinReach } from './discovery.service.js';
import { announce, announceNew } from './announce.js';
import { modelFor, openCheckout, reconcile, settleClosedPayment } from './payment.service.js';

/* ---------- Placing ---------- */

function assertCustomerReady(user) {
  if (env.REQUIRE_EMAIL_VERIFICATION && !user.emailVerifiedAt) {
    throw forbidden('Verify your email address before placing an order', 'EMAIL_NOT_VERIFIED');
  }
}

function pickAddress(user, addressId) {
  const a = user.addresses.id(addressId);
  if (!a) throw badRequest('Choose a delivery address', 'ADDRESS_REQUIRED');
  const { line1, line2, landmark, locality, city, state, pincode, location } = a.toObject();
  return { line1, line2, landmark, locality, city, state, pincode, location, contactName: user.name, contactPhone: user.phone };
}

function assertPaymentMethod(supplier, method) {
  if (method === 'cod' && !supplier.codSupported) throw badRequest('This supplier does not accept cash on delivery', 'COD_UNAVAILABLE');
  if (method === 'online' && !env.paymentsConfigured) throw badRequest('Online payment is not available right now', 'PAYMENTS_NOT_CONFIGURED');
}

function assertTotal(expected, actual) {
  if (expected !== actual) throw conflict('The price has changed. Please review the new total.', 'PRICE_CHANGED', { totalPaise: actual });
}

const commission = (paise) => Math.round((paise * env.PLATFORM_COMMISSION_PERCENT) / 100);

/** Shared by both kinds: creates the document and its payment, inside the caller's transaction. */
async function createWithPayment(kind, fields, session) {
  const online = fields.paymentMethod === 'online';
  const status = online ? S.PAYMENT_PENDING : S.PENDING;
  const [doc] = await modelFor(kind).create([{
    ...fields, status, history: [{ status, by: 'customer' }], commissionPaise: commission(fields.totalPaise),
    ...(online && { paymentExpiresAt: new Date(Date.now() + PAYMENT_WINDOW_MINUTES * 60_000) }),
  }], { session });
  const [payment] = await Payment.create([{
    kind, target: doc._id, targetNumber: doc.number, customer: doc.customer, supplier: doc.supplier, amountPaise: doc.totalPaise,
    method: fields.paymentMethod, mode: online ? env.paymentMode : 'none', status: online ? 'created' : 'cod_due',
  }], { session });
  doc.payment = payment._id;
  await doc.save({ session });
  return doc;
}

/** Runs the placement, and turns a repeated idempotency key into the original result instead of a duplicate. */
async function placeOnce(kind, user, idempotencyKey, work) {
  const Model = modelFor(kind);
  const previous = () => Model.findOne({ customer: user._id, idempotencyKey });
  let doc = await previous();
  let isNew = false;
  if (!doc) {
    try {
      doc = await inTransaction(work);
      isNew = true;
    } catch (err) {
      // The twin request may have won while this one ran. It then sees an empty cart or a taken slot,
      // so look for the twin's result before reporting any error.
      doc = await previous();
      if (!doc) {
        if (isDuplicateKey(err) && /tanker_1_bucket_1/.test(err.message)) {
          throw conflict('This tanker was just booked for that time. Choose another slot or tanker.', 'SLOT_TAKEN');
        }
        throw err;
      }
    }
  }
  if (isNew && doc.status === S.PENDING) await announceNew(kind, doc);
  try {
    return { doc, checkout: await reopen(doc, user) };
  } catch (err) {
    if (isNew) await closeUnpaid(kind, doc._id, 'Payment could not be started');
    throw err;
  }
}

async function reopen(doc, user) {
  if (doc.status !== S.PAYMENT_PENDING) return null;
  return openCheckout(await Payment.findById(doc.payment), user);
}

export async function retryCheckout(kind, id, user) {
  const doc = await modelFor(kind).findOne({ _id: id, customer: user._id });
  if (!doc) throw notFound('Order');
  if (doc.status !== S.PAYMENT_PENDING || doc.paymentExpiresAt < new Date()) throw conflict('This order is no longer awaiting payment', 'NOT_PAYABLE');
  return reopen(doc, user);
}

export async function quoteCart(cart, supplier) {
  const products = await Product.find({ _id: { $in: cart.items.map((i) => i.product) }, deletedAt: null }).lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const items = cart.items.map(({ product, quantity }) => {
    const p = byId.get(String(product));
    if (!p) return { product, quantity, problem: 'No longer sold' };
    const problem = !p.available ? 'Currently unavailable'
      : p.stock < quantity ? `Only ${p.stock} left`
        : quantity < p.minOrderQty ? `Minimum quantity is ${p.minOrderQty}` : undefined;
    return { product: p._id, name: p.name, size: p.size, imageUrl: p.imageUrl, stock: p.stock, minOrderQty: p.minOrderQty, quantity, pricePaise: p.pricePaise, linePaise: p.pricePaise * quantity, problem };
  });
  const itemsPaise = items.reduce((sum, i) => sum + (i.linePaise ?? 0), 0);
  const free = supplier?.freeDeliveryAbovePaise != null && itemsPaise >= supplier.freeDeliveryAbovePaise;
  const deliveryPaise = items.length && !free ? supplier?.deliveryFeePaise ?? 0 : 0;
  return { items, itemsPaise, deliveryPaise, totalPaise: itemsPaise + deliveryPaise };
}

export async function placeWaterOrder(user, { addressId, paymentMethod, expectedTotalPaise, idempotencyKey }) {
  assertCustomerReady(user);
  const address = pickAddress(user, addressId);
  return placeOnce('order', user, idempotencyKey, async (session) => {
    const cart = await Cart.findOne({ customer: user._id }).session(session);
    if (!cart?.items.length) throw badRequest('Your cart is empty', 'CART_EMPTY');
    const supplier = await Supplier.findById(cart.supplier).session(session);
    if (!supplier || !isBookable(supplier) || !supplier.services.drinkingWater) throw conflict('This supplier is not taking orders right now', 'SUPPLIER_UNAVAILABLE');
    const reach = withinReach(supplier, address.location);
    if (!reach.ok) throw badRequest('This supplier does not deliver to that address', 'OUT_OF_RANGE');
    assertPaymentMethod(supplier, paymentMethod);

    const quote = await quoteCart(cart, supplier);
    const problem = quote.items.find((i) => i.problem);
    if (problem) throw conflict(`${problem.name ?? 'An item'}: ${problem.problem}`, 'CART_ITEM_UNAVAILABLE');
    assertTotal(expectedTotalPaise, quote.totalPaise);

    for (const item of quote.items) {
      // The condition and the decrement are one atomic operation, so stock can never go below zero.
      const { modifiedCount } = await Product.updateOne(
        { _id: item.product, stock: { $gte: item.quantity }, available: true, deletedAt: null, pricePaise: item.pricePaise },
        { $inc: { stock: -item.quantity } }, { session },
      );
      if (!modifiedCount) throw conflict(`${item.name} has just sold out or changed`, 'CART_ITEM_UNAVAILABLE');
    }
    const activeOrders = await Order.countDocuments({ supplier: supplier._id, status: { $in: [S.PENDING, S.ACCEPTED, S.PREPARING] } }).session(session);
    const doc = await createWithPayment('order', {
      number: referenceNo('FAW'), customer: user._id, supplier: supplier._id, address, paymentMethod, idempotencyKey,
      items: quote.items.map(({ product, name, size, quantity, pricePaise, linePaise }) => ({ product, name, size, quantity, pricePaise, linePaise })),
      itemsPaise: quote.itemsPaise, deliveryPaise: quote.deliveryPaise, totalPaise: quote.totalPaise,
      distanceKm: round1(reach.km), eta: estimateEta({ km: reach.km, prepMinutes: supplier.prepMinutes, activeOrders }),
    }, session);
    await Cart.updateOne({ _id: cart._id }, { items: [], supplier: null }, { session });
    return doc;
  });
}

export async function placeTankerBooking(user, input) {
  assertCustomerReady(user);
  const { tankerId, addressId, usage, startsAt, paymentMethod, expectedTotalPaise, acknowledgeNonPotable, idempotencyKey } = input;
  const address = pickAddress(user, addressId);
  return placeOnce('booking', user, idempotencyKey, async (session) => {
    const tanker = await Tanker.findOne({ _id: tankerId, deletedAt: null }).session(session);
    const supplier = tanker && await Supplier.findById(tanker.supplier).session(session);
    const compliant = tanker && (!tanker.complianceValidUntil || tanker.complianceValidUntil > new Date());
    if (!tanker || tanker.status !== 'verified' || !tanker.available || !compliant || !isBookable(supplier) || !supplier.services.tankerWater) {
      throw conflict('This tanker is not available for booking', 'TANKER_UNAVAILABLE');
    }
    if (!tanker.usages.includes(usage)) throw badRequest('This tanker does not supply water for that use', 'USAGE_NOT_SUPPORTED');
    const potable = isPotable(tanker);
    if (!potable && !acknowledgeNonPotable) {
      throw badRequest('Confirm that you understand this water is not for drinking', 'NON_POTABLE_ACK_REQUIRED');
    }
    const reach = withinReach(supplier, address.location, Math.min(supplier.serviceRadiusKm, tanker.serviceRadiusKm));
    if (!reach.ok) throw badRequest('This tanker does not deliver to that address', 'OUT_OF_RANGE');
    assertPaymentMethod(supplier, paymentMethod);

    const start = resolveStart(startsAt);
    if (!withinHours(tanker, start)) throw badRequest(`This tanker runs from ${tanker.hours.from}:00 to ${tanker.hours.to}:00`, 'OUTSIDE_HOURS');
    const window = tankerWindow(tanker, start);
    const price = priceTanker(tanker, reach.km);
    assertTotal(expectedTotalPaise, price.totalPaise);

    const doc = await createWithPayment('booking', {
      number: referenceNo('FAT'), customer: user._id, supplier: supplier._id, tanker: tanker._id, address, usage, paymentMethod, idempotencyKey,
      registrationNumber: tanker.registrationNumber, capacityLitres: tanker.capacityLitres,
      deliveryType: startsAt ? 'scheduled' : 'immediate', startsAt: window.start, endsAt: window.end,
      waterSource: tanker.waterSource, waterSourceDetails: tanker.waterSourceDetails,
      potableVerified: potable, nonPotableAcknowledged: !potable,
      basePricePaise: price.basePaise, distancePricePaise: price.distancePaise, totalPaise: price.totalPaise,
      distanceKm: round1(reach.km), eta: startsAt ? undefined : tankerEta(tanker, reach.km, supplier),
    }, session);
    await TankerSlot.insertMany(
      bucketsFor(window.start, window.end).map((bucket) => ({ tanker: tanker._id, bucket, booking: doc._id })), { session },
    );
    return doc;
  });
}

/* ---------- Moving through the workflow ---------- */

/** Gives back what a closed order was holding: stock for water, time slots for tankers. */
async function release(kind, doc, session) {
  if (kind === 'booking') {
    await TankerSlot.deleteMany({ booking: doc._id }, { session });
    return;
  }
  for (const i of doc.items) await Product.updateOne({ _id: i.product }, { $inc: { stock: i.quantity } }, { session });
}

async function changeStatus(kind, id, from, to, { by, note, set = {} }) {
  const doc = await inTransaction(async (session) => {
    // "from" is part of the filter: if two people act at once, only one of them wins.
    const updated = await modelFor(kind).findOneAndUpdate(
      { _id: id, status: from },
      { $set: { status: to, ...set }, ...(CLOSED_STATUSES.includes(to) && { $unset: { liveLocation: 1 } }), $push: { history: { status: to, by, note } } }, { returnDocument: 'after', session },
    );
    if (!updated) return null;
    if (FAILED_STATUSES.includes(to)) await release(kind, updated, session);
    if (to === S.DELIVERED) {
      await Payment.updateOne({ target: id, status: 'cod_due' }, { status: 'cod_collected', paidAt: new Date() }, { session });
      for (const i of updated.items ?? []) await Product.updateOne({ _id: i.product }, { $inc: { soldCount: i.quantity } }, { session });
    }
    return updated;
  });
  if (!doc) return null;
  await settleClosedPayment(doc);
  await announce(kind, doc, by);
  return doc;
}

/** Applies one step after checking the state machine, the role and, where needed, the driver. */
export async function transition(kind, doc, to, { role, supplier, driverId, reason }) {
  const allowed = TRANSITIONS[kind][doc.status]?.[to];
  if (!allowed) throw conflict(`Cannot move from ${doc.status} to ${to}`, 'INVALID_TRANSITION');
  if (!allowed.includes(role)) {
    throw to === S.CANCELLED ? conflict('It is too late to cancel this order. Please contact support.', 'NOT_CANCELLABLE') : forbidden();
  }
  const set = {};
  if (to === S.DRIVER_ASSIGNED) {
    const driver = supplier.drivers.id(driverId);
    if (!driver?.active) throw badRequest('Choose one of your active drivers', 'DRIVER_REQUIRED');
    set.driver = { name: driver.name, phone: driver.phone };
  }
  if (FAILED_STATUSES.includes(to)) {
    if (!reason && role !== 'customer') throw badRequest('Give a reason', 'REASON_REQUIRED');
    set.closeReason = reason || 'Cancelled by customer';
  }
  if (to === S.DELIVERED) set.deliveredAt = new Date();
  const updated = await changeStatus(kind, doc._id, doc.status, to, { by: role, note: reason, set });
  if (!updated) throw conflict('This order was just updated by someone else. Refresh and try again.', 'STALE_STATUS');
  return updated;
}

const closeUnpaid = (kind, id, reason) => changeStatus(kind, id, S.PAYMENT_PENDING, S.EXPIRED, { by: 'system', note: reason, set: { closeReason: reason } });

/** Closes unpaid orders whose window has passed, checking with Razorpay first in case the money did arrive. */
export async function expireUnpaid(now = new Date()) {
  let closed = 0;
  for (const kind of ['order', 'booking']) {
    const due = await modelFor(kind).find({ status: S.PAYMENT_PENDING, paymentExpiresAt: { $lt: now } }).limit(100);
    for (const doc of due) {
      try {
        const payment = await Payment.findById(doc.payment);
        const settled = await reconcile(payment).catch((err) => {
          logger.warn({ number: doc.number, err: err.message }, 'Could not reconcile before expiry');
          return false; // Close anyway. A payment that arrives later is refunded by settle().
        });
        if (!settled && await closeUnpaid(kind, doc._id, 'Payment was not completed in time')) closed += 1;
      } catch (err) {
        logger.error({ err, number: doc.number }, 'Expiry failed');
      }
    }
  }
  return closed;
}

export async function findOwn(kind, id, owner) {
  const doc = await modelFor(kind).findOne({ _id: id, ...owner });
  if (!doc) throw notFound(kind === 'order' ? 'Order' : 'Booking');
  return doc;
}
