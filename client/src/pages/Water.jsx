import { useSearchParams } from 'react-router-dom';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button, Empty, Loaded, PageTitle, Pager } from '../components/ui.jsx';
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
    lat: at[0], lng: at[1], limit: 12, page: get('page') || 1, sort: get('sort') || 'popular', size: get('size') || undefined, q: get('q') || undefined, supplier: get('supplier') || undefined,
  }), [...at, params.toString()], { enabled: Boolean(location) });

  return (
    <div className="wrap py-8">
      <PageTitle sub="Only products in stock from suppliers that deliver to you.">Drinking water</PageTitle>
      {!location ? <Empty title="Set your location first" action={<Button onClick={openPicker}>Set location</Button>}>Prices, stock and delivery times depend on where you are.</Empty> : <>
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Size">{['', ...productSizes].map((s) => <button key={s} type="button" aria-pressed={get('size') === s} onClick={() => set('size', s)} className={`rounded-lg border px-3.5 py-2 text-sm font-semibold ${get('size') === s ? 'border-brand bg-brand text-white' : 'border-line hover:bg-mist'}`}>{s === '' ? 'All sizes' : s === 'BULK' ? 'Bulk' : s}</button>)}</div>
        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <input key={get('q')} className="input" type="search" aria-label="Search products" placeholder="Search, then press Enter" defaultValue={get('q')} onKeyDown={(e) => { if (e.key === 'Enter') set('q', e.target.value.trim()); }} onBlur={(e) => { if (e.target.value.trim() !== get('q')) set('q', e.target.value.trim()); }} />
          <select className="input" aria-label="Supplier" value={get('supplier')} onChange={(e) => set('supplier', e.target.value)}><option value="">All suppliers</option>{suppliers.data?.map((s) => <option key={s._id} value={s._id}>{s.businessName}</option>)}</select>
          <select className="input" aria-label="Sort by" value={get('sort')} onChange={(e) => set('sort', e.target.value)}><option value="">Most ordered</option><option value="price">Price, low to high</option><option value="price_desc">Price, high to low</option><option value="distance">Nearest first</option></select>
        </div>
        <Loaded state={state} empty={<Empty title="Nothing matches here" action={<Button variant="secondary" onClick={openPicker}>Change location</Button>}>Try another size or supplier, or a different delivery address.</Empty>}>
          {(d) => <><p className="mb-3 text-sm text-soft">{plural(d.meta.total, 'product')}</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{d.items.map((p) => <ProductCard key={p._id} product={p} />)}</div><Pager meta={d.meta} onPage={(p) => set('page', String(p))} /></>}
        </Loaded>
      </>}
    </div>
  );
}
