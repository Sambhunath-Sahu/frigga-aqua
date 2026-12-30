import { useConfig, useDeliveryLocation } from '../context/index.jsx';
import { cityPoint, nearestCity } from '../lib/places.js';
import { Button, Empty } from './ui.jsx';

/** Shown when nobody covers the chosen address. Offers the nearest listed city instead of a dead end. */
export function NoneHere({ title, children }) {
  const { states } = useConfig();
  const { location, setLocation, openPicker } = useDeliveryLocation();
  const c = nearestCity(states, location);
  return (
    <Empty title={title} action={<div className="flex flex-wrap justify-center gap-3"><Button onClick={openPicker}>Change location</Button>{c.km > 5 && <Button variant="secondary" onClick={() => setLocation(cityPoint(c.state, { ...c, name: c.city }))}>Look in {c.city}, {Math.round(c.km)} km away</Button>}</div>}>{children ?? 'No approved supplier delivers to this address right now.'}</Empty>
  );
}
