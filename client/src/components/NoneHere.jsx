import { useData, useDeliveryLocation } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { Button, Empty } from './ui.jsx';

/** Shown when nobody covers the chosen address. Offers the closest place that really has a supplier. */
export function NoneHere({ title, children }) {
  const { location, setLocation, openPicker } = useDeliveryLocation();
  const near = useData(async () => ({ hit: await api.get('/suppliers/nearest', { lat: location.lat, lng: location.lng }) }), [location.lat, location.lng]);
  const hit = near.data?.hit;
  const nobody = near.data && !hit;
  return (
    <Empty title={nobody ? 'No suppliers have joined yet' : title} action={<div className="flex flex-wrap justify-center gap-3"><Button onClick={openPicker}>Change location</Button>
      {hit?.distanceKm > 5 && <Button variant="secondary" onClick={() => setLocation({ lat: hit.lat, lng: hit.lng, label: [hit.name, hit.state].filter(Boolean).join(', ') })}>Look in {hit.name}, {hit.distanceKm} km away</Button>}
      {nobody && <Button variant="secondary" to="/become-a-supplier">Become a supplier</Button>}</div>}>{nobody ? 'Suppliers appear here as soon as they register and our team has verified their documents.' : children ?? 'No approved supplier delivers to this address right now.'}</Empty>
  );
}
