import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useConfig } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { Button, FormError } from './ui.jsx';

const CENTRE = [12.9716, 77.5946]; // Only where the map opens. It is never saved as anyone's location.
const icon = (color) => L.divIcon({
  className: '', iconSize: [30, 38], iconAnchor: [15, 37],
  html: `<svg width="30" height="38" viewBox="0 0 30 38"><path d="M15 1c8 0 14 6 14 14 0 9-14 22-14 22S1 24 1 15C1 7 7 1 15 1z" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="15" cy="15" r="5" fill="#fff"/></svg>`,
});

function useMap(ref, zoom) {
  const map = useRef(null);
  useEffect(() => {
    map.current = L.map(ref.current, { scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false }).setView(CENTRE, zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map.current);
    const resize = new ResizeObserver(() => map.current?.invalidateSize());
    resize.observe(ref.current);
    return () => { resize.disconnect(); map.current.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return map;
}

export const insideArea = (p, a) => p.lat >= a.minLat && p.lat <= a.maxLat && p.lng >= a.minLng && p.lng <= a.maxLng;

/** Picks exact coordinates from GPS, an address search or a tap on the map. */
export function PointPicker({ value, onChange, presets = [] }) {
  const { operatingArea } = useConfig();
  const box = useRef(null);
  const map = useMap(box, 11);
  const marker = useRef(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const pickRef = useRef();
  pickRef.current = (p) => {
    if (!insideArea(p, operatingArea)) { setError('That location is outside our Bengaluru service area.'); return; }
    setError(null);
    onChange(p);
  };

  useEffect(() => { map.current.on('click', (e) => pickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng, label: 'Pin on map' })); }, [map]);
  useEffect(() => {
    if (!value) return;
    if (!marker.current) {
      marker.current = L.marker([value.lat, value.lng], { icon: icon('#0369a1'), draggable: true, keyboard: true, alt: 'Selected location' }).addTo(map.current);
      marker.current.on('dragend', () => { const p = marker.current.getLatLng(); pickRef.current({ lat: p.lat, lng: p.lng, label: 'Pin on map' }); });
    }
    marker.current.setLatLng([value.lat, value.lng]);
    map.current.setView([value.lat, value.lng], Math.max(map.current.getZoom(), 15), { animate: false });
  }, [value?.lat, value?.lng, map]); // eslint-disable-line react-hooks/exhaustive-deps

  const locate = () => {
    if (!navigator.geolocation) { setError('This browser cannot share your location. Search or tap the map instead.'); return; }
    setBusy('gps');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setBusy(null); pickRef.current({ lat: coords.latitude, lng: coords.longitude, label: 'Current location' }); },
      () => { setBusy(null); setError('We could not get your location. Search for an address or tap the map instead.'); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  const find = async (text, direct) => {
    if (text.trim().length < 3) return;
    setBusy(text); setError(null); setResults(null);
    try {
      const list = await api.get('/geo/search', { q: text });
      if (!list.length) setError(`No match for "${text}". Try a nearby landmark, or tap the map.`);
      else if (direct) pickRef.current({ ...list[0], label: text });
      else setResults(list);
    } catch (e) { setError(e.message); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-3">
      <Button variant="secondary" className="w-full" busy={busy === 'gps'} onClick={locate}><Crosshair size={18} />Use my current location</Button>
      <div className="flex gap-2">
        {/* Not a nested form: this picker is also used inside forms. */}
        <input className="input" aria-label="Search for an address" placeholder="Search a street, apartment or landmark" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(q); } }} />
        <Button variant="secondary" aria-label="Search" busy={busy === q && Boolean(q)} onClick={() => find(q)}><Search size={18} /></Button>
      </div>
      {results && <ul className="divide-y divide-line rounded-xl border border-line">{results.map((r) => <li key={`${r.lat},${r.lng}`}><button type="button" className="w-full px-3 py-2.5 text-left text-sm hover:bg-mist" onClick={() => { pickRef.current(r); setResults(null); }}>{r.label}</button></li>)}</ul>}
      {presets.length > 0 && <div className="flex flex-wrap gap-1.5">{presets.map((p) => <button key={p} type="button" disabled={busy !== null} onClick={() => find(p, true)} className="rounded-md bg-mist px-2.5 py-1.5 text-sm font-medium text-deep hover:bg-sky-100 disabled:opacity-60">{p}</button>)}</div>}
      <FormError>{error}</FormError>
      <div ref={box} className="h-60 rounded-xl border border-line" role="application" aria-label="Map. Tap to set the exact location." />
      <p className="text-sm text-soft">{value ? 'Drag the pin to your exact entrance.' : 'Tap the map to drop a pin.'}</p>
    </div>
  );
}

/** Suppliers and the area each one covers, around the customer. */
export function CoverageMap({ centre, suppliers }) {
  const box = useRef(null);
  const map = useMap(box, 12);
  const layer = useRef(null);
  useEffect(() => {
    layer.current?.remove();
    const group = L.featureGroup().addTo(map.current);
    layer.current = group;
    if (centre) L.marker([centre.lat, centre.lng], { icon: icon('#0b2545'), alt: 'Your location' }).bindTooltip('Your location').addTo(group);
    suppliers.forEach((s) => {
      const at = [s.location.coordinates[1], s.location.coordinates[0]];
      const tip = document.createElement('span');
      tip.textContent = `${s.businessName}${s.distanceKm != null ? `, ${s.distanceKm} km` : ''}`; // textContent: names are typed by suppliers
      L.circle(at, { radius: s.serviceRadiusKm * 1000, color: '#0369a1', weight: 1, fillColor: '#38bdf8', fillOpacity: 0.09 }).addTo(group);
      L.marker(at, { icon: icon('#0ea5e9'), alt: s.businessName }).bindTooltip(tip).addTo(group);
    });
    if (group.getLayers().length) map.current.fitBounds(group.getBounds(), { padding: [12, 12], animate: false });
  }, [centre?.lat, centre?.lng, suppliers, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} className="h-80 rounded-2xl border border-line" role="application" aria-label="Map of supplier service areas" />;
}

/** The driver's last real position and the delivery address. */
export function TrackMap({ driver, home }) {
  const box = useRef(null);
  const map = useMap(box, 13);
  const marks = useRef(null);
  useEffect(() => {
    const [d, h] = [[driver.lat, driver.lng], [home.lat, home.lng]];
    if (!marks.current) {
      marks.current = {
        home: L.marker(h, { icon: icon('#0b2545'), alt: 'Your address' }).bindTooltip('Your address').addTo(map.current),
        driver: L.marker(d, { icon: icon('#059669'), alt: 'Driver' }).bindTooltip('Driver', { permanent: true, direction: 'top', offset: [0, -34] }).addTo(map.current),
        line: L.polyline([d, h], { color: '#0369a1', weight: 2, dashArray: '6 6' }).addTo(map.current),
      };
      map.current.fitBounds([d, h], { padding: [48, 48], maxZoom: 16, animate: false });
    }
    marks.current.driver.setLatLng(d);
    marks.current.line.setLatLngs([d, h]);
    if (!map.current.getBounds().contains(d)) map.current.fitBounds([d, h], { padding: [48, 48], maxZoom: 16, animate: false });
  }, [driver.lat, driver.lng, home.lat, home.lng, map]);
  return <div ref={box} className="h-72 rounded-xl border border-line" role="application" aria-label="Live map of the driver and your address" />;
}
