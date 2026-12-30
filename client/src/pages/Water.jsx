import { useSearchParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { BottlePhoto } from '../components/art.jsx';
import { NoneHere } from '../components/NoneHere.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button, Empty, Loaded, Pager } from '../components/ui.jsx';
import { useConfig, useData, useDeliveryLocation } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { plural } from '../lib/format.js';

export default function Water() {
  const { location, openPicker } = useDeliveryLocation();
  const { productSizes } = useConfig();
  const [params, setParams] = useSearchParams();
  const get = (k) => params.get(k) ?? '';
  const set = (k, v) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); if (k !== 'page') p.delete('page'); return p; }, { replace: true });
  const at = [location?.lat, location?.lng];
  const suppliers = useData(() => api.get('/suppliers', { lat: at[0], lng: at[1], service: 'drinkingWater' }), at, { enabled: Boolean(location) });
  const state = useData(() => api.page('/products', {
    lat: at[0], lng: at[1], limit: 12, page: get('page') || 1, sort: get('sort') || 'popular', size: get('size') || undefined, q: get('q') || undefined, supplier: get('supplier') || undefined, minRating: get('rating') || undefined,
  }), [...at, params.toString()], { enabled: Boolean(location), keep: true });

  return (
    <>
    <section className="relative overflow-hidden bg-gradient-to-b from-[#d9ecfd] to-white">
      <img src="/art/water-banner.webp" alt="" className="absolute inset-y-0 right-0 hidden h-full w-3/5 object-cover object-right md:block" style={{ maskImage: 'linear-gradient(to right, transparent, #000 30%)' }} />
      <div className="wrap relative py-10 md:py-16"><h1 className="text-4xl font-extrabold sm:text-5xl">Drinking <span className="text-[#1277d6]">water</span></h1><p className="mt-2 max-w-md text-lg">Only products in stock from suppliers that deliver to you.</p></div>
    </section>
    <div className="wrap py-6">
      {!location ? <Empty title="Set your location first" action={<Button onClick={openPicker}>Set location</Button>}>Prices, stock and delivery times depend on where you are.</Empty> : <>
        <div className="mb-5 grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-7" role="group" aria-label="Size">{productSizes.map((s) => { const on = get('size') === s; const name = s === 'BULK' ? 'Bulk' : s; return (
          <button key={s} type="button" aria-label={name} aria-pressed={on} onClick={() => set('size', on ? '' : s)} className={`relative overflow-hidden rounded-2xl border-2 bg-[#edf5fe] transition-shadow hover:shadow-lg ${on ? 'border-[#1277d6] shadow-lg' : 'border-white ring-1 ring-line'}`}>
            <span className="block h-36 sm:h-44"><BottlePhoto size={s} className="!object-contain object-bottom" /></span>
            {on && <span className="absolute right-2 top-2 rounded-full bg-[#1277d6] p-1 text-white"><Check size={16} strokeWidth={3} /></span>}
            <span className={`m-2 block rounded-full py-1.5 font-bold ${on ? 'bg-[#1277d6] text-white' : 'bg-[#cfe5fb]'}`}>{name}</span>
          </button>); })}</div>
        {get('size') && <button type="button" onClick={() => set('size', '')} className="mb-4 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold hover:bg-mist">Show all sizes</button>}
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input key={get('q')} className="input" type="search" aria-label="Search products" placeholder="Search, then press Enter" defaultValue={get('q')} onKeyDown={(e) => { if (e.key === 'Enter') set('q', e.target.value.trim()); }} onBlur={(e) => { if (e.target.value.trim() !== get('q')) set('q', e.target.value.trim()); }} />
          <select className="input" aria-label="Supplier" value={get('supplier')} onChange={(e) => set('supplier', e.target.value)}><option value="">All suppliers</option>{suppliers.data?.map((s) => <option key={s._id} value={s._id}>{s.businessName}</option>)}</select>
          <select className="input" aria-label="Sort by" value={get('sort')} onChange={(e) => set('sort', e.target.value)}><option value="">Most ordered</option><option value="rating">Highest rated supplier</option><option value="price">Price, low to high</option><option value="price_desc">Price, high to low</option><option value="distance">Nearest first</option></select>
          <select className="input" aria-label="Customer rating" value={get('rating')} onChange={(e) => set('rating', e.target.value)}><option value="">Any customer rating</option><option value="4.5">4.5 stars and up</option><option value="4">4 stars and up</option><option value="3">3 stars and up</option></select>
        </div>
        <Loaded state={state} empty={suppliers.data?.length ? <Empty title="Nothing matches here">Try another size, supplier or rating.</Empty> : <NoneHere title="No drinking water suppliers here yet" />}>
          {(d) => <><p className="mb-3 text-sm text-soft">{plural(d.meta.total, 'product')}</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{d.items.map((p) => <ProductCard key={p._id} product={p} />)}</div><Pager meta={d.meta} onPage={(p) => set('page', String(p))} /></>}
        </Loaded>
      </>}
    </div>
    </>
  );
}
