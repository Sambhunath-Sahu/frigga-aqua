import { env } from '../config/env.js';
import { OPERATING_AREA } from '../constants.js';
import { GeoCache } from '../models/index.js';
import { AppError } from '../utils/errors.js';
import { inOperatingArea } from '../utils/geo.js';

// Nominatim allows one request per second and asks for caching. Calls are queued to respect that.
let queue = Promise.resolve();
const MIN_GAP_MS = env.APP_ENV === 'test' ? 0 : 1100;
function throttled(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {}).then(() => new Promise((r) => { setTimeout(r, MIN_GAP_MS); }));
  return run;
}

/** Looks up an address. Coordinates always come from the geocoder, never from a guess by locality. */
export async function searchAddress(q) {
  const query = q.toLowerCase().replace(/\s+/g, ' ').trim();
  const cached = await GeoCache.findOne({ query }).lean();
  if (cached) return cached.results;

  const { minLng, maxLat, maxLng, minLat } = OPERATING_AREA;
  const url = new URL('/search', env.GEOCODER_URL);
  url.search = new URLSearchParams({
    q: /bengaluru|bangalore/.test(query) ? query : `${query}, Bengaluru`,
    format: 'jsonv2', limit: '5', countrycodes: 'in', bounded: '1', viewbox: [minLng, maxLat, maxLng, minLat].join(','),
  });

  let raw;
  try {
    raw = await throttled(async () => {
      const res = await fetch(url, {
        headers: { 'User-Agent': `FriggaAqua/1.0 (${env.GEOCODER_CONTACT ?? env.CLIENT_URL})` }, signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`geocoder ${res.status}`);
      return res.json();
    });
  } catch {
    throw new AppError(502, 'GEOCODER_UNAVAILABLE', 'Address search is unavailable. Use your current location or drop a pin on the map.');
  }
  const results = raw.map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) })).filter(inOperatingArea);
  await GeoCache.updateOne({ query }, { results, createdAt: new Date() }, { upsert: true });
  return results;
}
