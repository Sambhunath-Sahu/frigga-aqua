import { MapPin, Navigation, Phone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AddressText } from '../components/order.jsx';
import { Button, Loaded, Note, Status } from '../components/ui.jsx';
import { useData } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { timeOnly } from '../lib/format.js';

const SEND_EVERY_MS = 10_000;

/** The driver opens this from a link on their phone. No account needed: the link covers one delivery. */
export default function Drive() {
  const { token } = useParams();
  const state = useData(() => api.get(`/track/${token}`), [token], { live: true });
  const [sharing, setSharing] = useState(false);
  const [sentAt, setSentAt] = useState(null);
  const [error, setError] = useState(null);
  const lastSend = useRef(0);
  const ended = state.error?.status === 404;

  useEffect(() => {
    if (!sharing) return undefined;
    let lock;
    const keepAwake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not supported, the note below still applies */ } };
    const onVisible = () => { if (document.visibilityState === 'visible') keepAwake(); };
    keepAwake();
    document.addEventListener('visibilitychange', onVisible);
    const watch = navigator.geolocation.watchPosition(async ({ coords }) => {
      if (Date.now() - lastSend.current < SEND_EVERY_MS) return;
      lastSend.current = Date.now();
      try {
        await api.post(`/track/${token}`, { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy });
        setSentAt(new Date()); setError(null);
      } catch (e) { setError(e.message); if ([404, 409].includes(e.status)) { setSharing(false); state.reload(); } }
    }, (e) => { setError(e.code === 1 ? 'Location permission is off. Allow it for this site in your phone settings.' : 'Waiting for a GPS signal.'); if (e.code === 1) setSharing(false); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
    return () => { navigator.geolocation.clearWatch(watch); document.removeEventListener('visibilitychange', onVisible); lock?.release().catch(() => {}); };
  }, [sharing, token]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="mx-auto w-full max-w-md space-y-4 px-4 py-6">
      <p className="flex items-center gap-2 text-lg font-extrabold text-deep"><img src="/favicon.svg" alt="" width="32" />Frigga Aqua driver</p>
      {ended ? <Note tone="green">This delivery is finished, or the link is not valid. You can close this page.</Note> : <Loaded state={state}>{(d) => <>
        <div><h1 className="text-2xl font-bold">{d.number}</h1><p className="mt-1 flex items-center gap-2"><Status value={d.status} /><span className="text-soft">for {d.supplier.businessName}</span></p></div>
        <section className="card space-y-3 p-4"><p><b>{d.address.contactName}</b><br /><AddressText a={d.address} /></p>
          <div className="grid grid-cols-2 gap-2"><a href={`tel:${d.address.contactPhone}`} className="flex items-center justify-center gap-2 rounded-lg border border-line py-2.5 font-semibold"><Phone size={18} />Call</a><a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${d.address.location.coordinates[1]},${d.address.location.coordinates[0]}`} className="flex items-center justify-center gap-2 rounded-lg border border-line py-2.5 font-semibold"><Navigation size={18} />Directions</a></div></section>
        {!d.onTheWay ? <Note>You can share your location once {d.supplier.businessName} marks this delivery on its way. This page updates by itself.</Note>
          : <Button className="w-full !py-4 text-lg" variant={sharing ? 'danger' : 'primary'} onClick={() => { setError(null); if (!navigator.geolocation) setError('This phone cannot share its location.'); else setSharing(!sharing); }}><MapPin size={20} />{sharing ? 'Stop sharing location' : 'Share my live location'}</Button>}
        {sharing && <Note tone="green">{sentAt ? `Sharing. Last sent ${timeOnly(sentAt)}.` : 'Finding your position.'} Keep this page open and the screen on.</Note>}
        {error && <Note tone="red">{error}</Note>}
        <p className="text-sm text-soft">Only this customer and supplier can use your location, only for this delivery. It is deleted when the delivery ends.</p>
      </>}</Loaded>}
    </main>
  );
}
