import { env } from '../config/env.js';
import { ACTIVE_STATUSES, SLOT_MINUTES, TIMEZONE } from '../constants.js';
import { Order, Product, Supplier, Tanker, TankerSlot } from '../models/index.js';
import { badRequest } from '../utils/errors.js';
import { distanceKm, estimateEta, round1, toPoint, travelMinutes } from '../utils/geo.js';
import { escapeRegex } from '../utils/http.js';
import { complianceCurrent, isPotable } from './compliance.service.js';

const MAX_RADIUS_KM = 40;

export const supplierCard = (s) => ({
  _id: s._id, businessName: s.businessName, locality: s.locality, city: s.city, state: s.state, services: s.services,
  ratingAvg: round1(s.ratingAvg ?? 0), ratingCount: s.ratingCount ?? 0, verified: s.status === 'approved',
  acceptingOrders: s.acceptingOrders, codSupported: s.codSupported, upiAtDoor: Boolean(s.upiId), serviceRadiusKm: s.serviceRadiusKm,
  deliveryFeePaise: s.deliveryFeePaise, freeDeliveryAbovePaise: s.freeDeliveryAbovePaise,
  location: s.location, isDemo: s.isDemo,
});

// Demo suppliers are only ever visible on the demo site, even if their records are still in the database.
const findable = (service) => ({
  status: 'approved', acceptingOrders: true, ...complianceCurrent(), ...(service && { [`services.${service}`]: true }),
  ...(!env.DEMO_MODE && env.isDeployed && { isDemo: { $ne: true } }),
});

/** The closest open supplier anywhere in the country, for people nobody covers yet. */
export async function nearestSupplier(at) {
  const [s] = await Supplier.aggregate([
    { $geoNear: { near: toPoint(at), key: 'location', distanceField: 'meters', spherical: true, query: findable() } }, { $limit: 1 },
    { $project: { locality: 1, city: 1, state: 1, location: 1, meters: 1 } },
  ]);
  return s ? { name: s.city ?? s.locality, state: s.state ?? null, lat: s.location.coordinates[1], lng: s.location.coordinates[0], distanceKm: Math.round(s.meters / 1000) } : null;
}

/** Approved, compliant, open suppliers whose own delivery radius reaches the point, nearest first. */
export async function findNearbySuppliers({ lat, lng, service }) {
  const suppliers = await Supplier.aggregate([
    {
      $geoNear: {
        near: toPoint({ lat, lng }), key: 'location', distanceField: 'meters', spherical: true, maxDistance: MAX_RADIUS_KM * 1000,
        query: findable(service),
      },
    },
    { $match: { $expr: { $lte: ['$meters', { $multiply: ['$serviceRadiusKm', 1000] }] } } },
    { $project: { documents: 0, drivers: 0, email: 0, phone: 0, address: 0 } },
  ]);
  const load = await Order.aggregate([
    { $match: { supplier: { $in: suppliers.map((s) => s._id) }, status: { $in: ACTIVE_STATUSES } } },
    { $group: { _id: '$supplier', n: { $sum: 1 } } },
  ]);
  const active = new Map(load.map((l) => [String(l._id), l.n]));
  return suppliers.map((s) => {
    const km = s.meters / 1000;
    return {
      ...s, km,
      eta: estimateEta({ km, prepMinutes: s.prepMinutes, activeOrders: active.get(String(s._id)) ?? 0 }),
    };
  });
}

const PRODUCT_SORTS = {
  popular: { soldCount: -1, _id: 1 }, price: { pricePaise: 1, _id: 1 }, price_desc: { pricePaise: -1, _id: 1 }, newest: { createdAt: -1 },
};

export async function searchProducts({ lat, lng, size, q, supplier, minRating, sort, page, limit }) {
  const nearby = (await findNearbySuppliers({ lat, lng, service: 'drinkingWater' })).filter((s) => !minRating || (s.ratingCount && s.ratingAvg >= minRating));
  const byId = new Map(nearby.map((s) => [String(s._id), s]));
  const ids = supplier ? nearby.filter((s) => String(s._id) === supplier).map((s) => s._id) : nearby.map((s) => s._id);
  const filter = {
    supplier: { $in: ids }, deletedAt: null, available: true, stock: { $gt: 0 },
    ...(size && { size }),
    ...(q && { $or: ['name', 'brand'].map((f) => ({ [f]: { $regex: escapeRegex(q), $options: 'i' } })) }),
  };
  const present = (p) => {
    const s = byId.get(String(p.supplier));
    return { ...p, supplier: supplierCard(s), distanceKm: round1(s.km), eta: s.eta };
  };
  const total = await Product.countDocuments(filter);
  let items;
  if (sort === 'distance' || sort === 'rating') {
    const ranked = sort === 'rating' ? [...ids].sort((a, b) => byId.get(String(b)).ratingAvg - byId.get(String(a)).ratingAvg) : ids;
    const order = new Map(ranked.map((id, i) => [String(id), i]));
    const all = await Product.find(filter).lean(); // bounded by the suppliers in reach
    all.sort((a, b) => order.get(String(a.supplier)) - order.get(String(b.supplier)) || a.pricePaise - b.pricePaise);
    items = all.slice((page - 1) * limit, page * limit);
  } else {
    items = await Product.find(filter).sort(PRODUCT_SORTS[sort]).skip((page - 1) * limit).limit(limit).lean();
  }
  return { items: items.map(present), meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
}

/* ---------- Tankers ---------- */

const SLOT_MS = SLOT_MINUTES * 60_000;
const IMMEDIATE_LEAD_MINUTES = 15;
const MAX_ADVANCE_DAYS = 14;

/** Every 30-minute bucket that [start, end) touches. */
export function bucketsFor(start, end) {
  const out = [];
  for (let t = Math.floor(start / SLOT_MS) * SLOT_MS; t < end.getTime(); t += SLOT_MS) out.push(new Date(t));
  return out;
}

const hourIn = (date) => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return get('hour') + get('minute') / 60;
};
const withinHours = (t, start) => hourIn(start) >= t.hours.from && hourIn(start) < t.hours.to;

/** Validates a requested start. No startsAt means "as soon as possible". */
export function resolveStart(startsAt) {
  const now = Date.now();
  if (!startsAt) return new Date(now);
  if (startsAt < now + 60 * 60_000) throw badRequest('Scheduled deliveries must be at least one hour from now', 'INVALID_SLOT');
  if (startsAt > now + MAX_ADVANCE_DAYS * 86400_000) throw badRequest(`Book up to ${MAX_ADVANCE_DAYS} days ahead`, 'INVALID_SLOT');
  return startsAt;
}

export function priceTanker(t, km) {
  const extraKm = Math.max(0, Math.ceil(km - t.includedKm));
  const distancePaise = extraKm * t.perKmPaise;
  return { basePaise: t.basePricePaise, extraKm, distancePaise, totalPaise: t.basePricePaise + distancePaise };
}

export const tankerCard = (t) => ({
  _id: t._id, registrationNumber: t.registrationNumber, capacityLitres: t.capacityLitres,
  waterSource: t.waterSource, waterSourceDetails: t.waterSourceDetails,
  classification: isPotable(t) ? 'potable_verified' : 'non_potable',
  potableVerifiedUntil: isPotable(t) ? t.potableVerifiedUntil : null,
  usages: t.usages, tripMinutes: t.tripMinutes, hours: t.hours,
});

export const tankerWindow = (t, start) => ({ start, end: new Date(start.getTime() + t.tripMinutes * 60_000) });

export const tankerEta = (t, km, supplier) => {
  const min = Math.ceil((IMMEDIATE_LEAD_MINUTES + supplier.prepMinutes + travelMinutes(km, 'tanker')) / 5) * 5;
  return { minMinutes: min, maxMinutes: Math.ceil((min * 1.4 + 5) / 5) * 5 };
};

export async function searchTankers({ lat, lng, capacity, usage, startsAt, potableOnly, sort }) {
  const start = resolveStart(startsAt);
  const suppliers = await findNearbySuppliers({ lat, lng, service: 'tankerWater' });
  const byId = new Map(suppliers.map((s) => [String(s._id), s]));
  const tankers = await Tanker.find({
    supplier: { $in: suppliers.map((s) => s._id) }, status: 'verified', available: true, deletedAt: null, ...complianceCurrent(),
    ...(capacity && { capacityLitres: capacity }), ...(usage && { usages: usage }),
    ...(potableOnly && { potableVerifiedUntil: { $gt: new Date() } }),
  }).lean();
  const inReach = tankers.filter((t) => byId.get(String(t.supplier)).km <= t.serviceRadiusKm && withinHours(t, start));

  const conflicts = await Promise.all(inReach.map((t) => {
    const w = tankerWindow(t, start);
    return TankerSlot.exists({ tanker: t._id, bucket: { $in: bucketsFor(w.start, w.end) } });
  }));
  return inReach.filter((_, i) => !conflicts[i]).map((t) => {
    const s = byId.get(String(t.supplier));
    return {
      ...tankerCard(t), supplier: supplierCard(s), distanceKm: round1(s.km), price: priceTanker(t, s.km),
      eta: startsAt ? null : tankerEta(t, s.km, s), startsAt: start,
    };
  }).sort((a, b) => (sort === 'rating' ? b.supplier.ratingAvg - a.supplier.ratingAvg : sort === 'distance' ? a.distanceKm - b.distanceKm : 0) || a.price.totalPaise - b.price.totalPaise);
}

/** Free and busy buckets for one tanker over the next few days. Shows no customer information. */
export async function tankerAvailability(tanker, days = 3) {
  const from = new Date();
  const to = new Date(from.getTime() + days * 86400_000);
  const slots = await TankerSlot.find({ tanker: tanker._id, bucket: { $gte: new Date(from - SLOT_MS), $lt: to } }).sort({ bucket: 1 }).lean();
  return { slotMinutes: SLOT_MINUTES, tripMinutes: tanker.tripMinutes, hours: tanker.hours, busy: slots.map((s) => s.bucket) };
}

export const withinReach = (supplier, point, radiusKm = supplier.serviceRadiusKm) => {
  const km = distanceKm(supplier.location, point);
  return { km, ok: km <= radiusKm };
};
export { withinHours };
