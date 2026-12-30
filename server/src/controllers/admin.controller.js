import { ACTIVE_STATUSES, CLOSED_STATUSES, DOCUMENT_TYPES, ORDER_STATUS as S } from '../constants.js';
import { AuditLog, Complaint, Payment, Supplier, Tanker, User } from '../models/index.js';
import { adminOverview } from '../services/analytics.service.js';
import { createSupplier, revokeAllSessions } from '../services/auth.service.js';
import { isPotable, potabilityEvidence, supplierCompliance, tankerCompliance } from '../services/compliance.service.js';
import * as fulfilment from '../services/fulfilment.service.js';
import { notify } from '../services/notification.service.js';
import { storeFile } from '../services/storage.service.js';
import { modelFor, requestRefund } from '../services/payment.service.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { created, escapeRegex, ok, paginate } from '../utils/http.js';

const audit = (req, action, targetType, target, details) => AuditLog.create({ actor: req.user._id, action, targetType, target, details });
const contains = (q, ...fields) => q && { $or: fields.map((f) => ({ [f]: { $regex: escapeRegex(q), $options: 'i' } })) };

export const overview = async (req, res) => ok(res, await adminOverview());

/* Customers */
export async function listCustomers(req, res) {
  const { q, ...page } = req.valid.query;
  const { items, meta } = await paginate(User, { role: 'customer', ...contains(q, 'name', 'email', 'phone') }, { ...page, select: 'name email phone isActive emailVerifiedAt createdAt' });
  ok(res, items, meta);
}
export async function customerDetail(req, res) {
  const user = await User.findOne({ _id: req.valid.params.id, role: 'customer' }).lean();
  if (!user) throw notFound('Customer');
  const recent = (kind) => modelFor(kind).find({ customer: user._id }).sort({ createdAt: -1 }).limit(20).select('number status totalPaise createdAt').lean();
  const [orders, bookings, complaints] = await Promise.all([recent('order'), recent('booking'), Complaint.find({ customer: user._id }).sort({ createdAt: -1 }).limit(20).lean()]);
  const { _id, name, email, phone, isActive, createdAt } = user;
  ok(res, { _id, name, email, phone, isActive, createdAt, orders, bookings, complaints });
}
export async function setCustomerActive(req, res) {
  const { isActive } = req.valid.body;
  const user = await User.findOneAndUpdate({ _id: req.valid.params.id, role: 'customer' }, { isActive }, { returnDocument: 'after' });
  if (!user) throw notFound('Customer');
  if (!isActive) await revokeAllSessions(user._id);
  await audit(req, isActive ? 'customer.activate' : 'customer.deactivate', 'User', user._id);
  ok(res, { _id: user._id, isActive });
}

/* Suppliers */
const supplierView = (s) => ({ ...(s.toObject?.() ?? s), missingDocuments: supplierCompliance(s).missing });
const getSupplier = async (id) => {
  const s = await Supplier.findById(id);
  if (!s) throw notFound('Supplier');
  return s;
};
export async function listSuppliers(req, res) {
  const { q, status, ...page } = req.valid.query;
  const { items, meta } = await paginate(Supplier, { ...(status && { status }), ...contains(q, 'businessName', 'ownerName', 'phone') }, page);
  ok(res, items.map(supplierView), meta);
}
export async function addSupplier(req, res) {
  const { supplier } = await createSupplier(req.valid.body);
  await audit(req, 'supplier.added', 'Supplier', supplier._id);
  created(res, supplierView(supplier));
}
/** For suppliers who hand their papers to the office. Uploading is not verifying: the document still needs a review. */
export async function addSupplierDocument(req, res) {
  const s = await getSupplier(req.valid.params.id);
  const { asset } = await storeFile({ file: req.file, owner: s.owner, visibility: 'private' });
  s.documents.push({ ...req.valid.body, file: asset._id });
  await s.save();
  await audit(req, 'document.uploaded', 'Supplier', s._id, { type: req.valid.body.type });
  created(res, supplierView(s));
}
export async function supplierDetail(req, res) {
  const s = await getSupplier(req.valid.params.id);
  const [tankers, complaints] = await Promise.all([
    Tanker.find({ supplier: s._id, deletedAt: null }).lean(), Complaint.find({ supplier: s._id }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  ok(res, { ...supplierView(s), tankers, complaints });
}

/** Marks one document verified or rejected, then recalculates how long the holder stays compliant. */
async function reviewDocument(req, holder, complianceOf) {
  const doc = holder.documents.id(req.valid.params.docId);
  if (!doc) throw notFound('Document');
  const { status, note } = req.valid.body;
  if (status === 'verified' && doc.expiresAt && doc.expiresAt < new Date()) throw conflict('This document has expired', 'DOCUMENT_EXPIRED');
  doc.set({ status, reviewNote: note, reviewedBy: req.user._id, reviewedAt: new Date() });
  holder.complianceValidUntil = complianceOf(holder).validUntil;
  return doc;
}
async function tellSupplier(supplierId, message) {
  const s = await Supplier.findById(supplierId).select('owner').lean();
  await notify(s.owner, message);
}
export async function reviewSupplierDocument(req, res) {
  const s = await getSupplier(req.valid.params.id);
  const doc = await reviewDocument(req, s, supplierCompliance);
  // Losing a required document takes an approved supplier offline straight away.
  if (s.status === 'approved' && supplierCompliance(s).missing.length) s.set({ status: 'suspended', statusReason: `${DOCUMENT_TYPES[doc.type]} is no longer verified` });
  await s.save();
  await audit(req, `document.${doc.status}`, 'Supplier', s._id, { type: doc.type, note: doc.reviewNote });
  if (doc.status === 'rejected') {
    await notify(s.owner, { type: 'document', title: `${DOCUMENT_TYPES[doc.type]} was not accepted`, body: doc.reviewNote, link: '/supplier/profile', email: true });
  }
  ok(res, supplierView(s));
}
export async function decideSupplier(req, res) {
  const { status, reason } = req.valid.body;
  const s = await getSupplier(req.valid.params.id);
  const { missing, validUntil } = supplierCompliance(s);
  if (status === 'approved' && missing.length) {
    throw conflict(`Verify these documents first: ${missing.map((m) => m.label).join(', ')}`, 'DOCUMENTS_MISSING', missing);
  }
  s.set({ status, statusReason: reason ?? '', complianceValidUntil: validUntil });
  if (status === 'approved') s.approvedAt ??= new Date();
  await s.save();
  await audit(req, `supplier.${status}`, 'Supplier', s._id, { reason });
  await notify(s.owner, {
    type: 'supplier_status', title: `Your supplier account has been ${status}`, link: '/supplier', email: true,
    body: status === 'approved' ? 'You can now receive orders. Check your prices, stock and availability.' : reason,
  });
  ok(res, supplierView(s));
}

/* Tankers */
const tankerView = (t) => ({ ...(t.toObject?.() ?? t), potable: isPotable(t), missingDocuments: tankerCompliance(t).missing });
const getTanker = async (id) => {
  const t = await Tanker.findOne({ _id: id, deletedAt: null });
  if (!t) throw notFound('Tanker');
  return t;
};
export async function listTankers(req, res) {
  const { status, q, ...page } = req.valid.query;
  const { items, meta } = await paginate(Tanker, { deletedAt: null, ...(status && { status }), ...contains(q, 'registrationNumber') }, { ...page, populate: [{ path: 'supplier', select: 'businessName status' }] });
  ok(res, items.map(tankerView), meta);
}
export async function reviewTankerDocument(req, res) {
  const t = await getTanker(req.valid.params.id);
  const doc = await reviewDocument(req, t, tankerCompliance);
  if (doc.status === 'rejected') {
    if (doc.type === 'water_quality_report' && !potabilityEvidence(t)) t.potableVerifiedUntil = null;
    if (t.status === 'verified' && tankerCompliance(t).missing.length) t.set({ status: 'pending', statusReason: `${DOCUMENT_TYPES[doc.type]} is no longer verified` });
  }
  await t.save();
  await audit(req, `document.${doc.status}`, 'Tanker', t._id, { type: doc.type, note: doc.reviewNote });
  ok(res, tankerView(t));
}
export async function decideTanker(req, res) {
  const { status, reason } = req.valid.body;
  const t = await getTanker(req.valid.params.id);
  const { missing, validUntil } = tankerCompliance(t);
  if (status === 'verified' && missing.length) throw conflict(`Verify these documents first: ${missing.map((m) => m.label).join(', ')}`, 'DOCUMENTS_MISSING', missing);
  t.set({ status, statusReason: reason ?? '', complianceValidUntil: validUntil });
  await t.save();
  await audit(req, `tanker.${status}`, 'Tanker', t._id, { reason });
  await tellSupplier(t.supplier, { type: 'tanker', title: `Tanker ${t.registrationNumber} was ${status}`, body: reason, link: '/supplier/tankers', email: true });
  ok(res, tankerView(t));
}
/** The potable label is granted only against a verified, in-date report, and lapses when that report does. */
export async function decidePotability(req, res) {
  const t = await getTanker(req.valid.params.id);
  if (req.valid.body.potable) {
    if (!t.declaredPotable) throw conflict('The supplier has not declared this water potable', 'NOT_DECLARED');
    const report = potabilityEvidence(t);
    if (!report?.expiresAt) throw conflict('Verify a current water quality report first', 'REPORT_REQUIRED');
    t.potableVerifiedUntil = report.expiresAt;
  } else t.potableVerifiedUntil = null;
  await t.save();
  await audit(req, req.valid.body.potable ? 'tanker.potable_verified' : 'tanker.potable_revoked', 'Tanker', t._id);
  ok(res, tankerView(t));
}

/** Verified documents that have expired or will within 30 days. */
export async function compliance(req, res) {
  const soon = new Date(Date.now() + 30 * 86400_000);
  const match = { documents: { $elemMatch: { status: 'verified', expiresAt: { $lte: soon } } } };
  const [suppliers, tankers] = await Promise.all([
    Supplier.find(match).select('businessName documents').lean(),
    Tanker.find({ ...match, deletedAt: null }).select('registrationNumber documents supplier').populate('supplier', 'businessName').lean(),
  ]);
  const rows = (holder, name, supplierId) => holder.documents.filter((d) => d.status === 'verified' && d.expiresAt && d.expiresAt <= soon)
    .map((d) => ({ holder: name, supplierId, type: d.type, label: DOCUMENT_TYPES[d.type], expiresAt: d.expiresAt, expired: d.expiresAt < new Date() }));
  ok(res, [
    ...suppliers.flatMap((s) => rows(s, s.businessName, s._id)),
    ...tankers.flatMap((t) => rows(t, `${t.registrationNumber} (${t.supplier.businessName})`, t.supplier._id)),
  ].sort((a, b) => a.expiresAt - b.expiresAt));
}

/* Orders */
export async function listOrders(req, res) {
  const { kind, state, q, ...page } = req.valid.query;
  const status = { active: { $in: ACTIVE_STATUSES }, cancelled: { $in: [S.CANCELLED, S.REJECTED] }, delivered: S.DELIVERED }[state];
  const { items, meta } = await paginate(modelFor(kind), { ...(status && { status }), ...contains(q, 'number') }, {
    ...page, select: '-liveLocation', populate: [{ path: 'supplier', select: 'businessName phone' }, { path: 'customer', select: 'name phone' }, { path: 'payment', select: 'status mode method' }],
  });
  ok(res, items, meta);
}
export async function cancelOrder(req, res) {
  const { kind, id } = req.valid.params;
  const doc = await fulfilment.transition(kind, await fulfilment.findOwn(kind, id, {}), S.CANCELLED, { role: 'admin', reason: req.valid.body.reason });
  await audit(req, 'order.cancel', kind, doc._id, { reason: req.valid.body.reason });
  ok(res, doc);
}

/* Complaints */
export async function listComplaints(req, res) {
  const { status, ...page } = req.valid.query;
  const { items, meta } = await paginate(Complaint, status ? { status } : {}, { ...page, populate: [{ path: 'customer', select: 'name phone email' }, { path: 'supplier', select: 'businessName phone' }] });
  ok(res, items, meta);
}
export async function updateComplaint(req, res) {
  const c = await Complaint.findByIdAndUpdate(req.valid.params.id, { ...req.valid.body, handledBy: req.user._id }, { returnDocument: 'after' });
  if (!c) throw notFound('Complaint');
  await audit(req, `complaint.${c.status}`, 'Complaint', c._id, { resolution: c.resolution });
  await notify(c.customer, { type: 'complaint', title: `Complaint ${c.number} is ${c.status.replace('_', ' ')}`, body: c.resolution, link: `/orders/${c.kind}/${c.target}`, email: c.status !== 'in_review' });
  ok(res, c);
}

/* Payments and audit */
export async function listPayments(req, res) {
  const { status, ...page } = req.valid.query;
  const { items, meta } = await paginate(Payment, status ? { status } : {}, { ...page, populate: [{ path: 'customer', select: 'name' }, { path: 'supplier', select: 'businessName' }] });
  ok(res, items, meta);
}
export async function refundPayment(req, res) {
  const p = await Payment.findById(req.valid.params.id);
  if (!p) throw notFound('Payment');
  if (!['paid', 'refund_failed'].includes(p.status)) throw badRequest('This payment cannot be refunded', 'NOT_REFUNDABLE');
  const order = await modelFor(p.kind).findById(p.target).lean();
  if (!CLOSED_STATUSES.includes(order.status)) throw conflict('This order is still active. Cancel it and the refund follows automatically.', 'ORDER_ACTIVE');
  const result = await requestRefund(p._id, req.valid.body.reason ?? 'Refund approved by support');
  await audit(req, 'payment.refund', 'Payment', p._id, { result: result?.status });
  ok(res, result);
}
export async function auditLog(req, res) {
  const { items, meta } = await paginate(AuditLog, {}, { ...req.valid.query, populate: [{ path: 'actor', select: 'name email' }] });
  ok(res, items, meta);
}
