const rad = (d) => (d * Math.PI) / 180;
export function kmBetween(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6378.1 * Math.asin(Math.sqrt(h));
}
/** The closest listed city to a point, with its state and distance. */
export function nearestCity(states, p) {
  let best = null;
  for (const s of states) for (const c of s.cities) { const km = kmBetween(p, c); if (!best || km < best.km) best = { city: c.name, state: s.name, lat: c.lat, lng: c.lng, km }; }
  return best;
}
export const cityPoint = (state, c) => ({ lat: c.lat, lng: c.lng, label: `${c.name}, ${state}`, zoom: 12 });
/** Form values after the pin moves. City and state follow the pin until the person types their own. */
export function placeAt(states, values, point) {
  const next = nearestCity(states, point);
  const before = values.point && nearestCity(states, values.point);
  const theirs = values.city && values.city !== before?.city;
  return { ...values, point, ...(!theirs && next.km < 80 && { city: next.city, state: next.state }) };
}
