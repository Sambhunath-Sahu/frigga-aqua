import { ArrowRight, LocateFixed, MapPin } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CoverageMap } from '../components/maps.jsx';
import { BottlePhoto, TankerMotion } from '../components/art.jsx';
import { NoneHere } from '../components/NoneHere.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button, Empty, Loaded, Status } from '../components/ui.jsx';
import { describe } from '../components/order.jsx';
import { useAuth, useConfig, useData, useDeliveryLocation } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { litres, plural } from '../lib/format.js';
import { cityPoint } from '../lib/places.js';
import { SupplierRow } from './Suppliers.jsx';

function ActiveOrders() {
  const state = useData(async () => {
    const [a, b] = await Promise.all(['order', 'booking'].map((kind) => api.page('/customer/orders', { kind, state: 'active', limit: 3 })));
    return [...a.items.map((o) => ['order', o]), ...b.items.map((o) => ['booking', o])];
  }, [], { live: true });
  if (!state.data?.length) return null;
  return <section className="wrap mt-8"><h2 className="mb-3 text-xl font-bold">In progress</h2><div className="grid gap-3 md:grid-cols-2">{state.data.map(([kind, o]) => <Link key={o._id} to={`/orders/${kind}/${o._id}`} className="card flex items-center justify-between gap-3 p-4 hover:border-brand"><span className="min-w-0"><b className="block truncate">{describe(kind, o)}</b><span className="text-sm text-soft">{o.supplier.businessName}</span></span><Status value={o.status} /></Link>)}</div></section>;
}

export default function Home() {
  const { location, setLocation, openPicker } = useDeliveryLocation();
  const { tankerCapacities, states } = useConfig();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const at = location && { lat: location.lat, lng: location.lng };
  const popular = useData(() => api.page('/products', { ...at, sort: 'popular', limit: 4 }), [at?.lat, at?.lng], { enabled: Boolean(at) });
  const suppliers = useData(() => api.get('/suppliers', at), [at?.lat, at?.lng], { enabled: Boolean(at) });

  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-b from-white to-[#d9ecfd]">
        <img src="/art/tanker-hero.webp" alt="" width="984" height="770" fetchPriority="high" className="mx-auto -mb-6 w-full max-w-md mix-blend-multiply lg:absolute lg:inset-y-0 lg:right-0 lg:mb-0 lg:h-full lg:w-1/2 lg:max-w-none lg:object-contain lg:object-right" />
        <div className="wrap relative py-10 sm:py-20">
          <p className="mb-2 font-bold italic text-[#1277d6]">One Platform. Every Water Need.</p>
          <h1 className="max-w-xl text-4xl font-extrabold leading-[1.08] sm:text-5xl">Water for your home, office or site, anywhere in India</h1>
          <p className="mt-4 max-w-xl text-lg text-soft">Compare verified suppliers near you, see the price and the estimate up front, and follow the delivery.</p>
          <form className="mt-7 flex max-w-xl flex-col gap-2 rounded-2xl border border-line bg-white p-2 shadow-xl sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (!location) openPicker(); else navigate(`/water${q ? `?q=${encodeURIComponent(q)}` : ''}`); }}>
            <button type="button" onClick={openPicker} className="flex min-w-0 items-center gap-2 rounded-xl px-3 py-2.5 text-left text-ink hover:bg-mist sm:w-48"><MapPin size={18} className="shrink-0 text-brand" /><span className="truncate font-medium">{location?.label ?? 'Set your location'}</span></button>
            <input aria-label="Search drinking water" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a brand or product" className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-ink placeholder:text-slate-500" />
            <Button type="submit">Search</Button>
          </form>
        </div>
      </section>

      <section className="wrap -mt-1 grid gap-5 pt-8 lg:grid-cols-2" aria-label="Services">
        <Link to="/water" className="card group flex flex-col justify-between gap-6 bg-mist p-6 hover:border-brand">
          <div><h2 className="text-2xl font-bold">Drinking water</h2><p className="mt-1 max-w-sm text-soft">Sealed cans and bottles from 500 ml to 20 litres, and bulk orders, from suppliers whose FSSAI documents we have checked.</p></div>
          <div className="grid grid-cols-6 gap-1.5" aria-hidden="true">{['20L', '10L', '5L', '2L', '1L', '500ml'].map((s) => <span key={s} className="overflow-hidden rounded-lg text-center text-xs font-semibold text-soft"><span className="block h-28 bg-[#edf5fe]"><BottlePhoto size={s} className="!object-contain object-bottom" /></span>{s}</span>)}</div>
          <span className="flex items-center gap-1.5 font-bold text-brand">Order water <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" /></span>
        </Link>
        <Link to="/tankers" className="card group flex flex-col justify-between gap-6 bg-mist p-6 hover:border-brand">
          <div><h2 className="text-2xl font-bold">Water tanker booking</h2><p className="mt-1 max-w-sm text-soft">From 1,000 to 20,000 litres for homes, gardens, construction and business. Now or at a time you choose. Not sold for drinking.</p></div>
          <div><span className="block overflow-hidden rounded-xl"><TankerMotion className="h-44 w-full object-cover" /></span><p className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs font-semibold text-soft">{tankerCapacities.map((c) => <span key={c}>{litres(c)}</span>)}</p></div>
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
            <Loaded state={popular} empty={<NoneHere title="No drinking water suppliers here yet" />}>{(d) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{d.items.map((p) => <ProductCard key={p._id} product={p} />)}</div>}</Loaded>
          </section>
          <section className="wrap mt-10">
            <h2 className="mb-4 text-2xl font-bold">Suppliers that deliver to you</h2>
            <Loaded state={suppliers} empty={<Empty title="No suppliers cover this address yet" />}>{(list) => <div className="grid gap-5 lg:grid-cols-2"><div className="space-y-3">{list.slice(0, 5).map((s) => <SupplierRow key={s._id} s={s} />)}</div><CoverageMap centre={location} suppliers={list} /></div>}</Loaded>
          </section>
        </>
      )}
      <section className="wrap mt-12" aria-labelledby="india">
        <h2 id="india" className="text-2xl font-bold">All 28 states and 8 union territories</h2><p className="mb-4 mt-1 text-soft">Choose yours to see the suppliers there.</p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{states.map((s) => <li key={s.code}><button type="button" onClick={() => { setLocation(cityPoint(s.name, s.cities[0])); navigate('/suppliers'); }} className="card flex h-full w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:border-brand"><span className="font-semibold leading-tight">{s.name}</span><span className="shrink-0 text-sm text-soft">{plural(s.cities.length, 'city', 'cities')}</span></button></li>)}</ul>
      </section>
      <section className="wrap mt-12"><div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-mist p-6 sm:flex-row sm:items-center"><div><h2 className="text-xl font-bold">Do you supply water?</h2><p className="mt-1 text-soft">Register your business, upload your documents, and start taking orders once we have verified them.</p></div><Button to="/become-a-supplier" variant="secondary">Become a supplier</Button></div></section>
    </>
  );
}
