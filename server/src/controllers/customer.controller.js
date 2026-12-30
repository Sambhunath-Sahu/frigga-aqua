import { inTransaction } from '../config/db.js';
import { ACTIVE_STATUSES, ORDER_STATUS as S } from '../constants.js';
import { Cart, Complaint, Notification, Product, Review, Supplier } from '../models/index.js';
import { liveTracking } from '../services/tracking.service.js';
import { announceComplaint } from '../services/complaint.service.js';
import { supplierCard } from '../services/discovery.service.js';
import * as fulfilment from '../services/fulfilment.service.js';
import { modelFor, recordFailure, verifyCheckout } from '../services/payment.service.js';
import { badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { created, ok, paginate } from '../utils/http.js';
import { referenceNo } from '../utils/crypto.js';
import { toPoint } from '../utils/geo.js';
import { emitToUser } from '../realtime/socket.js';

/* Profile and addresses */
export async function updateProfile(req, res) {
  req.user.set(req.valid.body);
  await req.user.save();
  ok(res, req.user.toPublic());
}

function writeAddress(user, target, { lat, lng, ...body }) {
  const first = user.addresses.length === (target ? 1 : 0);
  const isDefault = body.isDefault || first || Boolean(target?.isDefault);
  if (isDefault) user.addresses.forEach((a) => { a.isDefault = false; });
  const value = { ...body, isDefault, location: toPoint({ lat, lng }) };
  if (target) target.set(value);
  else user.addresses.push(value);
}
export async function addAddress(req, res) {
  if (req.user.addresses.length >= 10) throw badRequest('You can save up to 10 addresses');
  writeAddress(req.user, null, req.valid.body);
  await req.user.save();
  created(res, req.user.addresses);
}
export async function updateAddress(req, res) {
  const target = req.user.addresses.id(req.valid.params.id);
  if (!target) throw notFound('Address');
  writeAddress(req.user, target, req.valid.body);
  await req.user.save();
  ok(res, req.user.addresses);
}
export async function deleteAddress(req, res) {
  const target = req.user.addresses.id(req.valid.params.id);
  if (!target) throw notFound('Address');
  target.deleteOne();
  if (target.isDefault && req.user.addresses.length) req.user.addresses[0].isDefault = true;
  await req.user.save();
  ok(res, req.user.addresses);
}

/* Cart: one supplier at a time, because one order is one delivery. */
async function cartView(userId) {
  const cart = await Cart.findOne({ customer: userId }).lean();
  if (!cart?.items.length) return { supplier: null, items: [], itemsPaise: 0, deliveryPaise: 0, totalPaise: 0 };
  const supplier = await Supplier.findById(cart.supplier).lean();
  return { supplier: supplier && supplierCard(supplier), ...await fulfilment.quoteCart(cart, supplier) };
}
export const getCart = async (req, res) => ok(res, await cartView(req.user._id));

export async function setCartItem(req, res) {
  const { productId, quantity, replaceCart } = req.valid.body;
  const cart = await Cart.findOne({ customer: req.user._id }) ?? new Cart({ customer: req.user._id });
  const existing = cart.items.find((i) => i.product.equals(productId));

  if (quantity === 0) {
    cart.items = cart.items.filter((i) => i !== existing);
  } else {
    const product = await Product.findOne({ _id: productId, deletedAt: null, available: true }).lean();
    if (!product) throw notFound('Product');
    if (product.stock < quantity) throw conflict(`Only ${product.stock} left in stock`, 'INSUFFICIENT_STOCK');
    if (cart.items.length && !cart.supplier.equals(product.supplier)) {
      if (!replaceCart) throw conflict('Your cart has items from another supplier. Start a new cart?', 'DIFFERENT_SUPPLIER');
      cart.items = [];
    }
    const kept = cart.items.find((i) => i.product.equals(productId));
    if (kept) kept.quantity = quantity;
    else cart.items.push({ product: productId, quantity });
    cart.supplier = product.supplier;
  }
  if (!cart.items.length) cart.supplier = null;
  await cart.save();
  ok(res, await cartView(req.user._id));
}
export async function clearCart(req, res) {
  await Cart.updateOne({ customer: req.user._id }, { items: [], supplier: null });
  ok(res, await cartView(req.user._id));
}

/* Placing and paying */
export const placeOrder = async (req, res) => {
  const { doc, checkout } = await fulfilment.placeWaterOrder(req.user, req.valid.body);
  created(res, { kind: 'order', order: doc, checkout });
};
export const placeBooking = async (req, res) => {
  const { doc, checkout } = await fulfilment.placeTankerBooking(req.user, req.valid.body);
  created(res, { kind: 'booking', order: doc, checkout });
};
export const payAgain = async (req, res) => ok(res, await fulfilment.retryCheckout(req.valid.params.kind, req.valid.params.id, req.user));
export async function verifyPayment(req, res) {
  const payment = await verifyCheckout(req.user._id, req.valid.body);
  ok(res, { status: payment.status, mode: payment.mode, kind: payment.kind, target: payment.target });
}
export async function paymentFailed(req, res) {
  // A customer-reported failure is a note only. It never changes the order.
  const { gatewayOrderId, gatewayPaymentId, reason } = req.valid.body;
  await recordFailure({ gatewayOrderId, customer: req.user._id }, { paymentId: gatewayPaymentId, reason });
  ok(res, { recorded: true });
}

/* History, tracking and after delivery */
export async function listOrders(req, res) {
  const { kind, state, ...page } = req.valid.query;
  const filter = { customer: req.user._id, ...(state === 'active' && { status: { $in: [S.PAYMENT_PENDING, ...ACTIVE_STATUSES] } }) };
  const { items, meta } = await paginate(modelFor(kind), filter, { ...page, populate: [{ path: 'supplier', select: 'businessName' }, { path: 'payment', select: 'status mode method' }] });
  ok(res, items, meta);
}
const own = (req) => fulfilment.findOwn(req.valid.params.kind, req.valid.params.id, { customer: req.user._id });

export async function orderDetail(req, res) {
  const doc = await own(req);
  await doc.populate([{ path: 'supplier', select: 'businessName phone locality city state location isDemo upiId' }, { path: 'payment', select: 'status mode method refund failures paidAt' }]);
  const [review, complaints] = await Promise.all([
    Review.findOne({ target: doc._id }).lean(), Complaint.find({ target: doc._id }).sort({ createdAt: -1 }).lean(),
  ]);
  const { liveLocation, ...order } = doc.toObject();
  if (doc.status === S.PENDING) delete order.supplier.upiId; // nobody should pay before the supplier has said yes
  ok(res, { ...order, kind: req.valid.params.kind, tracking: liveTracking(req.valid.params.kind, doc), review, complaints });
}
export async function cancelOrder(req, res) {
  const { kind } = req.valid.params;
  ok(res, await fulfilment.transition(kind, await own(req), S.CANCELLED, { role: 'customer', reason: req.valid.body.reason }));
}
export async function confirmDelivery(req, res) {
  const doc = await own(req);
  if (doc.status !== S.DELIVERED) throw conflict('This order has not been marked delivered yet', 'NOT_DELIVERED');
  doc.customerConfirmedAt ??= new Date();
  await doc.save();
  const supplier = await Supplier.findById(doc.supplier).select('owner').lean();
  emitToUser(supplier.owner, 'order:updated', { kind: req.valid.params.kind, id: doc._id, number: doc.number, status: doc.status });
  ok(res, { customerConfirmedAt: doc.customerConfirmedAt });
}

export async function reviewOrder(req, res) {
  const doc = await own(req);
  if (doc.status !== S.DELIVERED) throw conflict('You can rate a supplier after delivery', 'NOT_DELIVERED');
  const { rating, comment } = req.valid.body;
  try {
    const review = await inTransaction(async (session) => {
      const [r] = await Review.create([{ customer: req.user._id, supplier: doc.supplier, kind: req.valid.params.kind, target: doc._id, rating, comment }], { session });
      // Running average computed inside the update, so simultaneous reviews cannot overwrite each other.
      await Supplier.updateOne({ _id: doc.supplier }, [{
        $set: {
          ratingAvg: { $divide: [{ $add: [{ $multiply: ['$ratingAvg', '$ratingCount'] }, rating] }, { $add: ['$ratingCount', 1] }] },
          ratingCount: { $add: ['$ratingCount', 1] },
        },
      }], { session, updatePipeline: true });
      await modelFor(req.valid.params.kind).updateOne({ _id: doc._id }, { reviewed: true }, { session });
      return r;
    });
    created(res, review);
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('You have already rated this order', 'ALREADY_REVIEWED');
    throw err;
  }
}

export async function raiseComplaint(req, res) {
  const doc = await own(req);
  if ([S.PAYMENT_PENDING, S.EXPIRED].includes(doc.status)) throw conflict('Complaints can be raised once an order has been placed', 'NOT_ELIGIBLE');
  const complaint = await Complaint.create({
    ...req.valid.body, number: referenceNo('FAC'), customer: req.user._id, supplier: doc.supplier,
    kind: req.valid.params.kind, target: doc._id, targetNumber: doc.number,
  });
  await announceComplaint(complaint);
  created(res, complaint);
}

/* Shared by every role */
export async function notifications(req, res) {
  const { items, meta } = await paginate(Notification, { user: req.user._id }, req.valid.query);
  ok(res, items, { ...meta, unread: await Notification.countDocuments({ user: req.user._id, readAt: null }) });
}
export async function markNotificationsRead(req, res) {
  await Notification.updateMany({ user: req.user._id, readAt: null }, { readAt: new Date() });
  ok(res, { unread: 0 });
}
