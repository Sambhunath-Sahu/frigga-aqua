import { env } from '../config/env.js';
import { ACTIVE_STATUSES, ON_THE_WAY_STATUSES } from '../constants.js';
import { Supplier } from '../models/index.js';
import { emitToUser } from '../realtime/socket.js';
import { conflict, notFound } from '../utils/errors.js';
import { hmacHex, safeEqual } from '../utils/crypto.js';
import { distanceKm, round1, toPoint, travelMinutes } from '../utils/geo.js';
import { modelFor } from './payment.service.js';

const MIN_GAP_MS = 5000;
const STALE_MS = 2 * 60_000;
const sign = (kind, id) => hmacHex(env.JWT_ACCESS_SECRET, `track:${kind}:${id}`).slice(0, 40);

/** A link for one delivery. It is signed rather than stored, and stops working when the delivery ends. */
export const trackingToken = (kind, id) => `${kind}.${id}.${sign(kind, id)}`;

async function open(token) {
  const [kind, id, signature] = token.split('.');
  if (!safeEqual(signature, sign(kind, id))) throw notFound('Delivery');
  const doc = await modelFor(kind).findOne({ _id: id, status: { $in: ACTIVE_STATUSES }, 'driver.name': { $exists: true } });
  if (!doc) throw notFound('Active delivery');
  return { kind, doc };
}

export async function deliveryForDriver(token) {
  const { kind, doc } = await open(token);
  const supplier = await Supplier.findById(doc.supplier).select('businessName phone').lean();
  return {
    kind, number: doc.number, status: doc.status, onTheWay: ON_THE_WAY_STATUSES.includes(doc.status), driver: doc.driver.name,
    address: doc.address, supplier: { businessName: supplier.businessName, phone: supplier.phone },
  };
}

export async function saveLocation(token, { lat, lng, accuracyM }) {
  const { kind, doc } = await open(token);
  if (!ON_THE_WAY_STATUSES.includes(doc.status)) throw conflict('Sharing starts once the supplier marks this delivery on its way', 'NOT_ON_THE_WAY');
  if (doc.liveLocation && Date.now() - doc.liveLocation.at < MIN_GAP_MS) return { saved: false };
  // The status is in the filter, so a late update cannot put a location back on a finished order.
  const { modifiedCount } = await modelFor(kind).updateOne(
    { _id: doc._id, status: { $in: ON_THE_WAY_STATUSES } }, { liveLocation: { point: toPoint({ lat, lng }), accuracyM, at: new Date() } },
  );
  if (modifiedCount) emitToUser(doc.customer, 'order:location', { kind, id: doc._id });
  return { saved: Boolean(modifiedCount) };
}

/** What the customer may see: the last real position, its age, and the time left from there. */
export function liveTracking(kind, doc) {
  if (!doc.liveLocation || !ON_THE_WAY_STATUSES.includes(doc.status)) return null;
  const { point, accuracyM, at } = doc.liveLocation;
  const km = distanceKm(point, doc.address.location);
  const base = travelMinutes(km, kind === 'order' ? 'can' : 'tanker');
  const moving = ['DISPATCHED', 'OUT_FOR_DELIVERY'].includes(doc.status);
  return {
    lat: point.coordinates[1], lng: point.coordinates[0], accuracyM, at, stale: Date.now() - at > STALE_MS, distanceKm: round1(km),
    eta: moving ? { minMinutes: Math.max(1, Math.round(base)), maxMinutes: Math.max(5, Math.ceil((base * 1.4) / 5) * 5) } : null,
  };
}
