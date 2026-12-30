import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { NoneHere } from '../components/NoneHere.jsx';
import { CoverageMap } from '../components/maps.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Badge, Button, DemoBadge, Empty, Loaded, Note, PageTitle, Pager, Rating, RatingSummary, Stars, Verified } from '../components/ui.jsx';
import { useAuth, useData, useDeliveryLocation } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { dateOnly, eta, rupees } from '../lib/format.js';

export const SupplierRow = ({ s }) => (
  <Link to={`/suppliers/${s._id}`} className="card block p-4 hover:border-brand">
    <span className="flex flex-wrap items-center gap-2"><b className="text-lg">{s.businessName}</b><Verified /><DemoBadge show={s.isDemo} /></span>
    <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-soft"><Rating avg={s.ratingAvg} count={s.ratingCount} />{s.distanceKm != null && <span>{s.distanceKm} km away</span>}{s.eta && s.services.drinkingWater && <span>About {eta(s.eta)}</span>}</span>
    <span className="mt-2 flex gap-1.5">{s.services.drinkingWater && <Badge tone="blue">Drinking water</Badge>}{s.services.tankerWater && <Badge tone="blue">Tankers</Badge>}{s.codSupported && <Badge>Cash on delivery</Badge>}</span>
    {s.city && <span className="mt-2 block text-sm text-soft">{s.locality}, {s.state}</span>}
  </Link>
);
export const place = (s) => [...new Set([s.locality, s.city, s.state])].filter(Boolean).join(', ');

export default function Suppliers() {
  const { location, openPicker } = useDeliveryLocation();
  const { user } = useAuth();
  const state = useData(() => api.get('/suppliers', { lat: location.lat, lng: location.lng }), [location?.lat, location?.lng], { enabled: Boolean(location) });
  const [sort, setSort] = useState('near');
  const [min, setMin] = useState(0);
  const view = (list) => list.filter((s) => !min || (s.ratingCount && s.ratingAvg >= min)).sort((a, b) => (sort === 'rating' ? b.ratingAvg - a.ratingAvg : a.distanceKm - b.distanceKm));
  return (
    <div className="wrap py-8">
      <PageTitle sub="Each circle is the area a supplier has chosen to serve." action={!user && <Button variant="secondary" to="/become-a-supplier">Become a supplier</Button>}>Suppliers near you</PageTitle>
      {location && <div className="mb-5 grid max-w-xl gap-3 sm:grid-cols-2"><select className="input" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}><option value="near">Nearest first</option><option value="rating">Highest rated</option></select><select className="input" aria-label="Customer rating" value={min} onChange={(e) => setMin(Number(e.target.value))}><option value={0}>Any rating</option><option value={4.5}>4.5 stars and up</option><option value={4}>4 stars and up</option><option value={3}>3 stars and up</option></select></div>}
      {!location ? <Empty title="Where should we look?" action={<Button onClick={openPicker}>Set location</Button>} /> : (
        <Loaded state={state} empty={<NoneHere title="No suppliers cover this address yet" />}>
          {(list) => <div className="grid gap-5 lg:grid-cols-2"><div className="space-y-3">{view(list).map((s) => <SupplierRow key={s._id} s={s} />)}{!view(list).length && <Empty title="No supplier here has that rating" />}</div><div className="lg:sticky lg:top-24 lg:self-start"><CoverageMap centre={location} suppliers={list} /></div></div>}
        </Loaded>
      )}
    </div>
  );
}

export function SupplierDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const state = useData(() => api.get(`/suppliers/${id}`), [id]);
  const reviews = useData(() => api.page(`/suppliers/${id}/reviews`, { limit: 10, page }), [id, page]);
  return (
    <div className="wrap py-8">
      <Loaded state={state}>{(s) => (
        <>
          <PageTitle sub={place(s)}><span className="flex flex-wrap items-center gap-3">{s.businessName}<Verified /><DemoBadge show={s.isDemo} /></span></PageTitle>
          <p className="-mt-3 mb-6 flex flex-wrap gap-x-5 gap-y-1 text-[15px]"><Rating avg={s.ratingAvg} count={s.ratingCount} /><span>Delivers up to {s.serviceRadiusKm} km</span><span>{s.deliveryFeePaise ? `Delivery ${rupees(s.deliveryFeePaise)}${s.freeDeliveryAbovePaise != null ? `, free above ${rupees(s.freeDeliveryAbovePaise)}` : ''}` : 'Free delivery'}</span><span>{s.codSupported ? 'Accepts cash on delivery' : 'Online payment only'}</span></p>
          {s.products.length > 0 && <><h2 className="mb-3 text-xl font-bold">Drinking water</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{s.products.map((p) => <ProductCard key={p._id} product={p} showSupplier={false} />)}</div></>}
          {s.services.tankerWater && <div className="card mt-6 flex flex-wrap items-center justify-between gap-3 p-5"><p className="font-medium">This supplier also runs water tankers.</p><Button to="/tankers" variant="secondary">Search tankers</Button></div>}
          <h2 className="mb-3 mt-8 text-xl font-bold">Customer ratings</h2>
          <Note className="mb-4">Only a customer with a completed delivery can rate, once per delivery. {user?.role === 'customer' ? <Link to="/orders" className="font-semibold underline">Rate one of your deliveries</Link> : <Link to="/login" className="font-semibold underline">Sign in to rate a delivery</Link>}</Note>
          <Loaded state={reviews} empty={<p className="text-soft">No ratings yet.</p>}>{(d) => <><RatingSummary avg={s.ratingAvg} count={s.ratingCount} breakdown={d.meta.breakdown} /><ul className="mt-4 grid gap-3 md:grid-cols-2">{d.items.map((r) => <li key={r._id} className="card p-4"><p className="flex justify-between"><b>{r.by}</b><span className="text-sm text-soft">{dateOnly(r.createdAt)}</span></p><p className="mt-1 flex items-center gap-2"><Stars value={r.rating} />{r.isDemo && <Badge>Sample rating</Badge>}</p>{r.comment && <p className="mt-1.5">{r.comment}</p>}</li>)}</ul><Pager meta={d.meta} onPage={setPage} /></>}</Loaded>
        </>
      )}</Loaded>
    </div>
  );
}
