import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AddressChoice, PaymentChoice, usePlace } from '../components/Checkout.jsx';
import { Button, Check, DemoBadge, Empty, Field, Loaded, Modal, Note, PageTitle, Rating, Verified, WaterClass } from '../components/ui.jsx';
import { useAuth, useConfig, useData, useDeliveryLocation, useToast } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { draft } from '../lib/draft.js';
import { dateTime, eta, label, litres, plural, rupees } from '../lib/format.js';
import { TankerMotion, TankerSize } from '../components/art.jsx';
import { NoneHere } from '../components/NoneHere.jsx';

const istNow = (addMs = 0) => new Date(Date.now() + 5.5 * 3600_000 + addMs).toISOString();
const hourName = (h) => (h % 24 === 0 ? '12 am' : h === 12 ? '12 pm' : h < 12 ? `${h} am` : `${h - 12} pm`);

function BookDialog({ tanker: t, usage, startsAt, onClose, onTaken }) {
  const { user } = useAuth();
  const [addressId, setAddressId] = useState(null);
  const [payment, setPayment] = useState(null);
  const [ack, setAck] = useState(false);
  const { place, busy, errorNode } = usePlace((b) => api.post('/customer/bookings', b));
  const potable = t.classification === 'potable_verified';
  // The price depends on the exact address, so it is quoted again for the address chosen here.
  const address = user?.addresses.find((a) => a._id === addressId);
  const quote = useData(async () => {
    const [lng, lat] = address.location.coordinates;
    const list = await api.get('/tankers', { lat, lng, capacity: t.capacityLitres, usage, startsAt });
    return { hit: list.find((x) => x._id === t._id) ?? null };
  }, [addressId], { enabled: Boolean(address) });
  const hit = quote.data?.hit;
  return (
    <Modal title={`Book ${litres(t.capacityLitres)} tanker`} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2"><WaterClass potable={potable} /><span className="text-sm">{label(t.waterSource)}: {t.waterSourceDetails}</span></div>
        <AddressChoice value={addressId} onChange={setAddressId} />
        <PaymentChoice value={payment} onChange={setPayment} cod={t.supplier.codSupported} upiAtDoor={t.supplier.upiAtDoor} />
        {!potable && <Note tone="amber"><Check checked={ack} onChange={(e) => setAck(e.target.checked)}>I understand this water is not for drinking or cooking.</Check></Note>}
        {quote.error && <Note tone="red">{quote.error.message}</Note>}
        {address && quote.data && !hit && <Note tone="red">This tanker cannot serve that address at this time. Choose another address or tanker.</Note>}
        {hit && <dl className="space-y-1.5 rounded-xl bg-mist p-4 text-[15px]">
          <div className="flex justify-between"><dt>Delivery</dt><dd className="font-medium">{startsAt ? dateTime(startsAt) : `As soon as possible, about ${eta(hit.eta)}`}</dd></div>
          <div className="flex justify-between"><dt>Tanker, {litres(t.capacityLitres)}</dt><dd className="tabular-nums">{rupees(hit.price.basePaise)}</dd></div>
          {hit.price.extraKm > 0 && <div className="flex justify-between"><dt>Distance, {hit.price.extraKm} km extra</dt><dd className="tabular-nums">{rupees(hit.price.distancePaise)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-1.5 text-lg font-bold"><dt>Total</dt><dd className="tabular-nums">{rupees(hit.price.totalPaise)}</dd></div>
        </dl>}
        {errorNode}
        <Button className="w-full" busy={busy} disabled={!hit || !payment || (!potable && !ack)} onClick={() => place({
          tankerId: t._id, addressId, usage, startsAt, choice: payment, expectedTotalPaise: hit.price.totalPaise, acknowledgeNonPotable: ack,
        }, (e) => { quote.reload(); if (e.code === 'SLOT_TAKEN') onTaken(); })}>{payment && payment !== 'cod' ? 'Continue to payment' : 'Confirm booking'}</Button>
      </div>
    </Modal>
  );
}

export default function Tankers() {
  const { location, openPicker } = useDeliveryLocation();
  const { tankerCapacities, waterUsages } = useConfig();
  const { user, ready: signedIn } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const here = useLocation();
  const [f, setF] = useState(() => ({ capacity: 5000, usage: 'domestic', when: 'now', at: '', potableOnly: false, sort: 'price', ...draft.load('tankers') }));
  useEffect(() => { draft.save('tankers', f); }, [f]);
  const [booking, setBooking] = useState(null);
  const startsAt = f.when === 'later' && f.at ? new Date(`${f.at}:00+05:30`).toISOString() : undefined;
  const ready = Boolean(location) && (f.when === 'now' || Boolean(startsAt));
  const state = useData(() => api.get('/tankers', { lat: location.lat, lng: location.lng, capacity: f.capacity, usage: f.usage, startsAt, potableOnly: f.potableOnly || undefined, sort: f.sort }), [location?.lat, location?.lng, f.capacity, f.usage, startsAt, f.potableOnly, f.sort], { enabled: ready, keep: true });
  const book = (t) => {
    if (!user) navigate('/login', { state: { from: here.pathname } });
    else if (user.role !== 'customer') toast('Sign in with a customer account to book.', 'error');
    else setBooking(t);
  };
  return (
    <div className="wrap py-8">
      <div className="grid items-center gap-6 md:grid-cols-[1.1fr_1fr]"><div><PageTitle sub="Tanker water is not sold for drinking. For drinking water, order sealed cans.">Book a water tanker</PageTitle></div><div className="mb-6 overflow-hidden rounded-2xl border border-line shadow-lg"><TankerMotion eager className="h-auto w-full" /></div></div>
      <div className="card space-y-5 bg-mist p-5">
        <fieldset><legend className="mb-2 text-sm font-medium">How much water?</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{tankerCapacities.map((c) => <button key={c} type="button" aria-pressed={f.capacity === c} onClick={() => setF({ ...f, capacity: c })} className={`rounded-xl border-2 bg-white p-2 text-sm font-bold ${f.capacity === c ? 'border-brand text-brand shadow-lg' : 'border-transparent'}`}><TankerSize capacity={c} /></button>)}</div>
        </fieldset>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="What is it for?"><select value={f.usage} onChange={(e) => setF({ ...f, usage: e.target.value })}>{waterUsages.map((u) => <option key={u} value={u}>{label(u)}</option>)}</select></Field>
          <Field label="When?"><select value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })}><option value="now">As soon as possible</option><option value="later">Schedule for later</option></select></Field>
          {f.when === 'later' && <Field label="Date and time" hint="From 1 hour to 14 days ahead"><input type="datetime-local" step="1800" min={istNow(3600_000).slice(0, 16)} max={istNow(14 * 86400_000).slice(0, 16)} value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} /></Field>}
        </div>
        <Field label="Sort by" className="max-w-xs"><select value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })}><option value="price">Price, low to high</option><option value="rating">Highest rated</option><option value="distance">Nearest first</option></select></Field>
        <Check checked={f.potableOnly} onChange={(e) => setF({ ...f, potableOnly: e.target.checked })}>Only show water with a verified, in-date potability report</Check>
      </div>
      <div className="mt-6">
        {!location ? <Empty title="Set your location first" action={<Button onClick={openPicker}>Set location</Button>}>We check which tankers can reach you.</Empty>
          : !ready ? <Empty title="Choose a date and time" />
            : <Loaded state={state} empty={<NoneHere title="No tanker is free for that">Try another size, a different time, or another use. Tankers already booked for this slot are not shown.</NoneHere>}>
              {(list) => <><p className="mb-3 text-sm text-soft">{plural(list.length, 'tanker')} available, {{ price: 'lowest price', rating: 'highest rated', distance: 'nearest' }[f.sort]} first</p><ul className="space-y-3">{list.map((t) => (
                <li key={t._id} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
                  <span className="w-full shrink-0 overflow-hidden rounded-xl sm:w-44"><TankerMotion className="h-auto w-full" /></span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="flex flex-wrap items-center gap-2"><Link to={`/suppliers/${t.supplier._id}`} className="text-lg font-bold hover:text-brand">{t.supplier.businessName}</Link><Verified /><DemoBadge show={t.supplier.isDemo} /></p>
                    <WaterClass potable={t.classification === 'potable_verified'} />
                    <p className="text-[15px]">Source: {label(t.waterSource)}. <span className="text-soft">{t.waterSourceDetails}</span></p>
                    <p className="flex flex-wrap gap-x-4 text-sm text-soft"><Rating avg={t.supplier.ratingAvg} count={t.supplier.ratingCount} /><span>{t.distanceKm} km away</span><span>{t.eta ? `About ${eta(t.eta)}` : 'Free at your time'}</span><span>Runs {t.hours.from === 0 && t.hours.to === 24 ? 'all day' : `${hourName(t.hours.from)} to ${hourName(t.hours.to)}`}</span></p>
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end"><span className="sm:text-right"><b className="block text-xl tabular-nums">{rupees(t.price.totalPaise)}</b><span className="text-sm text-soft">{t.price.extraKm ? `includes ${t.price.extraKm} km extra` : 'delivery included'}</span></span><Button disabled={!signedIn} onClick={() => book(t)}>Book</Button></div>
                </li>))}</ul></>}
            </Loaded>}
      </div>
      {booking && user && <BookDialog tanker={booking} usage={f.usage} startsAt={startsAt} onClose={() => setBooking(null)} onTaken={state.reload} />}
    </div>
  );
}
