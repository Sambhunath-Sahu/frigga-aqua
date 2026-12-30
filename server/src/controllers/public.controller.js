import { env } from '../config/env.js';
import { pingDb } from '../config/db.js';
import {
  DOCUMENT_TYPES, OPERATING_AREA, PRODUCT_SIZES, REQUIRED_SUPPLIER_DOCS, REQUIRED_TANKER_DOCS, TANKER_CAPACITIES, WATER_SOURCES, WATER_USAGES,
} from '../constants.js';
import { STATES } from '../geography.js';
import { FileAsset, Product, Review, Supplier, Tanker } from '../models/index.js';
import * as discovery from '../services/discovery.service.js';
import { searchAddress } from '../services/geo.service.js';
import { readFile } from '../services/storage.service.js';
import { notFound } from '../utils/errors.js';
import { ok, paginate } from '../utils/http.js';
import { round1 } from '../utils/geo.js';

export async function health(req, res) {
  const dbUp = await pingDb();
  res.status(dbUp ? 200 : 503).json({
    success: dbUp,
    data: { status: dbUp ? 'ok' : 'degraded', database: dbUp ? 'connected' : 'disconnected', environment: env.APP_ENV, uptimeSeconds: Math.round(process.uptime()) },
  });
}

/** Public settings the frontend needs, including which integrations are really switched on. */
export const config = async (req, res) => ok(res, {
  states: STATES, operatingArea: OPERATING_AREA, productSizes: PRODUCT_SIZES, tankerCapacities: TANKER_CAPACITIES,
  waterUsages: WATER_USAGES, waterSources: WATER_SOURCES, documentTypes: DOCUMENT_TYPES,
  requiredDocuments: { supplier: REQUIRED_SUPPLIER_DOCS, tanker: REQUIRED_TANKER_DOCS },
  payments: { online: env.paymentsConfigured, mode: env.paymentMode }, email: env.emailConfigured, demo: env.DEMO_MODE, requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION,
  support: { email: env.SUPPORT_EMAIL ?? null, phone: env.SUPPORT_PHONE ?? null, address: env.BUSINESS_ADDRESS ?? null },
});

export const products = async (req, res) => {
  const { items, meta } = await discovery.searchProducts(req.valid.query);
  ok(res, items, meta);
};

export const suppliers = async (req, res) => {
  const list = await discovery.findNearbySuppliers(req.valid.query);
  ok(res, list.map((s) => ({ ...discovery.supplierCard(s), distanceKm: round1(s.km), eta: s.eta })));
};

export const nearest = async (req, res) => ok(res, await discovery.nearestSupplier(req.valid.query));

async function publicSupplier(id) {
  const s = await Supplier.findOne({ _id: id, status: 'approved' }).lean();
  if (!s) throw notFound('Supplier');
  return s;
}
export async function supplierDetail(req, res) {
  const s = await publicSupplier(req.valid.params.id);
  const productList = await Product.find({ supplier: s._id, deletedAt: null, available: true }).sort({ size: 1 }).lean();
  ok(res, { ...discovery.supplierCard(s), prepMinutes: s.prepMinutes, products: productList });
}
export async function supplierReviews(req, res) {
  const s = await publicSupplier(req.valid.params.id);
  const { items, meta } = await paginate(Review, { supplier: s._id }, { ...req.valid.query, populate: [{ path: 'customer', select: 'name' }] });
  // How many customers gave each score, five stars first.
  const counts = new Map((await Review.aggregate([{ $match: { supplier: s._id } }, { $group: { _id: '$rating', n: { $sum: 1 } } }])).map((c) => [c._id, c.n]));
  // First name only: a public review should not identify the customer.
  ok(res, items.map((r) => ({ _id: r._id, rating: r.rating, comment: r.comment, createdAt: r.createdAt, by: r.customer?.name.split(' ')[0], isDemo: r.isDemo })), { ...meta, breakdown: [5, 4, 3, 2, 1].map((n) => ({ rating: n, count: counts.get(n) ?? 0 })) });
}

export const tankers = async (req, res) => ok(res, await discovery.searchTankers(req.valid.query));
export async function tankerAvailability(req, res) {
  const t = await Tanker.findOne({ _id: req.valid.params.id, status: 'verified', deletedAt: null }).lean();
  if (!t) throw notFound('Tanker');
  ok(res, await discovery.tankerAvailability(t));
}

export const geocode = async (req, res) => ok(res, await searchAddress(req.valid.query.q));

export async function publicFile(req, res) {
  const asset = await FileAsset.findOne({ _id: req.valid.params.id, visibility: 'public' });
  if (!asset) throw notFound('File');
  res.set({ 'Content-Type': asset.mimeType, 'Cache-Control': 'public, max-age=86400' }).send(await readFile(asset));
}
/** Verification documents: the owner and admins only. */
export async function privateFile(req, res) {
  const asset = await FileAsset.findById(req.valid.params.id);
  if (!asset || (req.user.role !== 'admin' && !asset.owner.equals(req.user._id))) throw notFound('File');
  res.set({ 'Content-Type': asset.mimeType, 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="${asset.originalName}"` })
    .send(await readFile(asset));
}
