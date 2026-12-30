import { ACTIVE_STATUSES, CLOSED_STATUSES, CONTACT_VISIBLE_STATUSES, ORDER_STATUS as S } from '../constants.js';
import { Complaint, Product, Tanker, TankerBooking } from '../models/index.js';
import { trackingToken } from '../services/tracking.service.js';
import { supplierOverview } from '../services/analytics.service.js';
import { isPotable, requiredSupplierDocs, supplierCompliance, tankerCompliance } from '../services/compliance.service.js';
import * as fulfilment from '../services/fulfilment.service.js';
import { notifyAdmins } from '../services/notification.service.js';
import { modelFor } from '../services/payment.service.js';
import { storeFile } from '../services/storage.service.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { created, ok, paginate } from '../utils/http.js';
import { toPoint } from '../utils/geo.js';

const profileView = (s) => ({ ...s.toObject(), requiredDocuments: requiredSupplierDocs(s.services), missingDocuments: supplierCompliance(s).missing });

export const overview = async (req, res) => ok(res, await supplierOverview(req.supplier));
export const profile = async (req, res) => ok(res, profileView(req.supplier));

export async function updateProfile(req, res) {
  const { lat, lng, ...body } = req.valid.body;
  const s = req.supplier;
  const added = body.services && ['drinkingWater', 'tankerWater'].some((k) => body.services[k] && !s.services[k]);
  s.set({ ...body, ...(lat !== undefined && { location: toPoint({ lat, lng }) }) });
  // Taking on a new kind of water needs its own checks, so an approved supplier goes back to review.
  if (added && s.status === 'approved') {
    s.status = 'pending';
    s.statusReason = 'Service added. Awaiting review.';
    await notifyAdmins({ type: 'supplier_application', title: `${s.businessName} added a service`, body: 'Review it before they can take orders again.', link: '/admin/suppliers' });
  }
  await s.save();
  ok(res, profileView(s));
}

async function attachDocument(holder, req) {
  const { asset } = await storeFile({ file: req.file, owner: req.user._id, visibility: 'private' });
  holder.documents.push({ ...req.valid.body, file: asset._id });
  await holder.save();
}
export async function uploadDocument(req, res) {
  await attachDocument(req.supplier, req);
  await notifyAdmins({ type: 'document', title: `${req.supplier.businessName} uploaded a document`, link: '/admin/suppliers' });
  created(res, profileView(req.supplier));
}
export async function uploadImage(req, res) {
  const { url } = await storeFile({ file: req.file, owner: req.user._id, visibility: 'public' });
  created(res, { url });
}

/* Drivers */
export async function addDriver(req, res) {
  req.supplier.drivers.push(req.valid.body);
  await req.supplier.save();
  created(res, req.supplier.drivers);
}
export async function updateDriver(req, res) {
  const d = req.supplier.drivers.id(req.valid.params.id);
  if (!d) throw notFound('Driver');
  d.set(req.valid.body);
  await req.supplier.save();
  ok(res, req.supplier.drivers);
}

/* Products */
function assertService(supplier, service) {
  if (!supplier.services[service]) throw forbidden('Add this service to your business profile first', 'SERVICE_NOT_OFFERED');
}
export async function listProducts(req, res) {
  const { items, meta } = await paginate(Product, { supplier: req.supplier._id, deletedAt: null }, req.valid.query);
  ok(res, items, meta);
}
export async function createProduct(req, res) {
  assertService(req.supplier, 'drinkingWater');
  created(res, await Product.create({ ...req.valid.body, supplier: req.supplier._id }));
}
export async function updateProduct(req, res) {
  const p = await Product.findOneAndUpdate(
    { _id: req.valid.params.id, supplier: req.supplier._id, deletedAt: null }, { $set: req.valid.body }, { returnDocument: 'after', runValidators: true },
  );
  if (!p) throw notFound('Product');
  ok(res, p);
}
export async function deleteProduct(req, res) {
  // Soft delete, because past orders still refer to it.
  const p = await Product.findOneAndUpdate({ _id: req.valid.params.id, supplier: req.supplier._id, deletedAt: null }, { deletedAt: new Date(), available: false });
  if (!p) throw notFound('Product');
  ok(res, { deleted: true });
}

/* Tankers */
const tankerView = (t) => ({ ...(t.toObject?.() ?? t), potable: isPotable(t), missingDocuments: tankerCompliance(t).missing });
const ownTanker = async (req) => {
  const t = await Tanker.findOne({ _id: req.valid.params.id, supplier: req.supplier._id, deletedAt: null });
  if (!t) throw notFound('Tanker');
  return t;
};
export async function listTankers(req, res) {
  const { items, meta } = await paginate(Tanker, { supplier: req.supplier._id, deletedAt: null }, req.valid.query);
  ok(res, items.map(tankerView), meta);
}
export async function createTanker(req, res) {
  assertService(req.supplier, 'tankerWater');
  const t = await Tanker.create({ ...req.valid.body, supplier: req.supplier._id });
  await notifyAdmins({ type: 'tanker', title: `New tanker ${t.registrationNumber}`, body: `${req.supplier.businessName} registered a tanker for verification.`, link: '/admin/tankers' });
  created(res, tankerView(t));
}

// Facts an admin checked. Changing one puts the tanker back in the queue.
const VERIFIED_FIELDS = ['registrationNumber', 'capacityLitres', 'waterSource', 'waterSourceDetails', 'declaredPotable'];
export async function updateTanker(req, res) {
  const t = await ownTanker(req);
  t.set(req.valid.body);
  if (VERIFIED_FIELDS.some((f) => t.isModified(f))) {
    t.set({ status: 'pending', statusReason: 'Details changed. Awaiting verification.', potableVerifiedUntil: null });
  }
  await t.save();
  ok(res, tankerView(t));
}
export async function deleteTanker(req, res) {
  const t = await ownTanker(req);
  if (await TankerBooking.exists({ tanker: t._id, status: { $in: [S.PAYMENT_PENDING, ...ACTIVE_STATUSES] } })) {
    throw conflict('This tanker still has open bookings', 'HAS_BOOKINGS');
  }
  // The number is freed so the vehicle can be registered again, for example after a sale.
  await Tanker.updateOne({ _id: t._id }, { deletedAt: new Date(), available: false, registrationNumber: `${t.registrationNumber}#${t.id}` });
  ok(res, { deleted: true });
}
export async function uploadTankerDocument(req, res) {
  const t = await ownTanker(req);
  if (req.valid.body.type === 'water_quality_report' && !req.valid.body.expiresAt) {
    throw badRequest('Enter the date the water quality report is valid until', 'EXPIRY_REQUIRED');
  }
  await attachDocument(t, req);
  await notifyAdmins({ type: 'document', title: `Document added for tanker ${t.registrationNumber}`, link: '/admin/tankers' });
  created(res, tankerView(t));
}

/* Orders */

/** Before accepting, a supplier sees the area and distance only. Contact details appear after acceptance. */
export function forSupplier(doc, kind) {
  const o = doc.toObject?.() ?? { ...doc };
  delete o.idempotencyKey;
  if (!CONTACT_VISIBLE_STATUSES.includes(o.status)) {
    const { locality, city, state, pincode } = o.address;
    o.address = { locality, city, state, pincode };
  }
  if (o.driver?.name && ACTIVE_STATUSES.includes(o.status)) o.trackingToken = trackingToken(kind, o._id);
  return o;
}
export async function listOrders(req, res) {
  const { kind, state, ...page } = req.valid.query;
  const status = {
    new: S.PENDING, active: { $in: ACTIVE_STATUSES.filter((s) => s !== S.PENDING) }, closed: { $in: CLOSED_STATUSES }, all: { $nin: [S.PAYMENT_PENDING, S.EXPIRED] },
  }[state];
  const { items, meta } = await paginate(modelFor(kind), { supplier: req.supplier._id, status }, { ...page, populate: [{ path: 'payment', select: 'status mode method' }] });
  ok(res, items.map((o) => forSupplier(o, kind)), meta);
}
export async function changeOrderStatus(req, res) {
  const { kind, id } = req.valid.params;
  const { status, driverId, reason } = req.valid.body;
  const doc = await fulfilment.findOwn(kind, id, { supplier: req.supplier._id });
  ok(res, forSupplier(await fulfilment.transition(kind, doc, status, { role: 'supplier', supplier: req.supplier, driverId, reason }), kind));
}

/* Complaints */
export async function listComplaints(req, res) {
  const { items, meta } = await paginate(Complaint, { supplier: req.supplier._id }, req.valid.query);
  ok(res, items.map(({ customer, ...c }) => c), meta);
}
export async function respondToComplaint(req, res) {
  const c = await Complaint.findOneAndUpdate(
    { _id: req.valid.params.id, supplier: req.supplier._id, status: { $in: ['open', 'in_review'] } }, { $set: req.valid.body }, { returnDocument: 'after' },
  );
  if (!c) throw notFound('Open complaint');
  await notifyAdmins({ type: 'complaint', title: `Supplier replied to ${c.number}`, link: '/admin/complaints' });
  ok(res, c);
}
