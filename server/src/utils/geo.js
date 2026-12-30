import { OPERATING_AREA } from '../constants.js';

const EARTH_KM = 6378.1; // same radius MongoDB uses for spherical queries
const rad = (d) => (d * Math.PI) / 180;

export const toPoint = ({ lat, lng }) => ({ type: 'Point', coordinates: [lng, lat] });

export function distanceKm(a, b) {
  const [lng1, lat1] = a.coordinates;
  const [lng2, lat2] = b.coordinates;
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

export const inOperatingArea = ({ lat, lng }) =>
  lat >= OPERATING_AREA.minLat && lat <= OPERATING_AREA.maxLat
  && lng >= OPERATING_AREA.minLng && lng <= OPERATING_AREA.maxLng;

export const round1 = (n) => Math.round(n * 10) / 10;

// Planning assumptions, not measurements. Tune them once there are real deliveries to compare with.
const ROAD_FACTOR = 1.4;
const SPEED_KMPH = { can: 18, tanker: 15 };
const QUEUE_MINUTES = 6;

export const travelMinutes = (km, vehicle) => (km * ROAD_FACTOR * 60) / SPEED_KMPH[vehicle];

/** Estimated delivery window in minutes from distance, preparation time and the supplier's open orders. */
export function estimateEta({ km, prepMinutes, activeOrders = 0, vehicle = 'can' }) {
  const base = prepMinutes + travelMinutes(km, vehicle) + activeOrders * QUEUE_MINUTES;
  const to5 = (n) => Math.ceil(n / 5) * 5;
  return { minMinutes: to5(base), maxMinutes: to5(base * 1.4 + 5) };
}
