import { ArrowRight, LocateFixed, MapPin } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CoverageMap } from '../components/maps.jsx';
import { BottleArt, ProductCard } from '../components/ProductCard.jsx';
import { Button, Empty, Loaded, Status } from '../components/ui.jsx';
import { describe } from '../components/order.jsx';
import { useAuth, useConfig, useData, useDeliveryLocation } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { litres } from '../lib/format.js';
import { SupplierRow } from './Suppliers.jsx';

/** Tank drawn at the height its capacity earns. */
export function TankLevel({ capacity, selected }) {
  const h = 24 + Math.sqrt(capacity / 20000) * 66;
  return <span className={`level block h-20 w-full rounded-lg ${selected ? '' : 'opacity-80'}`} aria-hidden="true"><i style={{ height: `${h}%` }} /></span>;
}

function ActiveOrders() {
  const state = useData(async () => {
    const [a, b] = await Promise.all(['order', 'booking'].map((kind) => api.page('/customer/orders', { kind, state: 'active', limit: 3 })));
    return [...a.items.map((o) => ['order', o]), ...b.items.map((o) => ['booking', o])];
  }, [], { live: true });
  if (!state.data?.length) return null;
  return <section className="wrap mt-8"><h2 className="mb-3 text-xl font-bold">In progress</h2><div className="grid gap-3 md:grid-cols-2">{state.data.map(([kind, o]) => <Link key={o._id} to={`/orders/${kind}/${o._id}`} className="card flex items-center justify-between gap-3 p-4 hover:border-brand"><span className="min-w-0"><b className="block truncate">{describe(kind, o)}</b><span className="text-sm text-soft">{o.supplier.businessName}</span></span><Status value={o.status} /></Link>)}</div></section>;
}

export default function Home() {
  const { location, openPicker } = useDeliveryLocation();
  const { tankerCapacities } = useConfig();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const at = location && { lat: location.lat, lng: location.lng };
  const popular = useData(() => api.page('/products', { ...at, sort: 'popular', limit: 4 }), [at?.lat, at?.lng], { enabled: Boolean(at) });
  const suppliers = useData(() => api.get('/suppliers', at), [at?.lat, at?.lng], { enabled: Boolean(at) });

  return (
    <>
      <section className="bg-deep text-white">
        <div className="wrap py-10 sm:py-14">
          <h1 className="max-w-2xl text-4xl font-extrabold leading-[1.08] sm:text-5xl">Water for your home, office or site in Bengaluru</h1>
          <p className="mt-4 max-w-xl text-lg text-sky-100">Compare verified suppliers near you, see the price and the estimate up front, and follow the delivery.</p>
          <form className="mt-7 flex max-w-2xl flex-col gap-2 rounded-2xl bg-white p-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (!location) openPicker(); else navigate(`/water${q ? `?q=${encodeURIComponent(q)}` : ''}`); }}>
            <button type="button" onClick={openPicker} className="flex min-w-0 items-center gap-2 rounded-xl px-3 py-2.5 text-left text-ink hover:bg-mist sm:w-56"><MapPin size={18} className="shrink-0 text-brand" /><span className="truncate font-medium">{location?.label ?? 'Set your location'}</span></button>
            <input aria-label="Search drinking water" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a brand or product" className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-ink placeholder:text-slate-500" />
            <Button type="submit">Search</Button>
          </form>
        </div>
      </section>

      <section className="wrap -mt-1 grid gap-5 pt-8 lg:grid-cols-2" aria-label="Services">
        <Link to="/water" className="card group flex flex-col justify-between gap-6 bg-mist p-6 hover:border-brand">
          <div><h2 className="text-2xl font-bold">Drinking water</h2><p className="mt-1 max-w-sm text-soft">Sealed cans and bottles from 500 ml to 20 litres, and bulk orders, from suppliers whose FSSAI documents we have checked.</p></div>
          <div className="flex h-24 items-end gap-1" aria-hidden="true">{['20L', '10L', '5L', '2L', '1L', '500ml'].map((s) => <span key={s} className="h-24 flex-1"><BottleArt size={s} /></span>)}</div>
          <span className="flex items-center gap-1.5 font-bold text-brand">Order water <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" /></span>
        </Link>
        <Link to="/tankers" className="card group flex flex-col justify-between gap-6 bg-mist p-6 hover:border-brand">
          <div><h2 className="text-2xl font-bold">Water tanker booking</h2><p className="mt-1 max-w-sm text-soft">From 1,000 to 20,000 litres for homes, gardens, construction and business. Now or at a time you choose. Not sold for drinking.</p></div>
          <div className="grid grid-cols-6 gap-1.5 text-center text-[11px] font-semibold sm:gap-2 sm:text-xs text-soft">{tankerCapacities.map((c) => <span key={c}><TankLevel capacity={c} selected />{litres(c)}</span>)}</div>
          <span className="flex items-center gap-1.5 font-bold text-brand">Book a tanker <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" /></span>
        </Link>
      </section>

      {user?.role === 'customer' && <ActiveOrders />}

      {!location ? (
        <section className="wrap mt-10"><Empty title="Set your location to see who delivers to you" action={<Button onClick={openPicker}><LocateFixed size={18} />Set location</Button>}>We only show suppliers whose delivery area really covers your address.</Empty></section>
      ) : (
        <>
          <section className="wrap mt-10">
            <div className="mb-4 flex items-end justify-between"><h2 className="text-2xl font-bold">Popular near you</h2><Link to="/water" className="font-semibold text-brand hover:underline">See all water</Link></div>
            <Loaded state={popular} empty={<Empty title="No drinking water suppliers here yet">No approved supplier covers this address right now. Try another location, or check back soon.</Empty>}>{(d) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{d.items.map((p) => <ProductCard key={p._id} product={p} />)}</div>}</Loaded>
          </section>
          <section className="wrap mt-10">
            <h2 className="mb-4 text-2xl font-bold">Suppliers that deliver to you</h2>
            <Loaded state={suppliers} empty={<Empty title="No suppliers cover this address yet" />}>{(list) => <div className="grid gap-5 lg:grid-cols-2"><div className="space-y-3">{list.slice(0, 5).map((s) => <SupplierRow key={s._id} s={s} />)}</div><CoverageMap centre={location} suppliers={list} /></div>}</Loaded>
          </section>
        </>
      )}
      <section className="wrap mt-12"><div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-mist p-6 sm:flex-row sm:items-center"><div><h2 className="text-xl font-bold">Do you supply water in Bengaluru?</h2><p className="mt-1 text-soft">Register your business, upload your documents, and start taking orders once we have verified them.</p></div><Button to="/become-a-supplier" variant="secondary">Become a supplier</Button></div></section>
    </>
  );
}
