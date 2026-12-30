import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useCart, useToast } from '../context/index.jsx';
import { eta, rupees } from '../lib/format.js';
import { Button, DemoBadge, Modal, Rating, Verified } from './ui.jsx';

// Bottle outlines drawn to relative scale, shown until the supplier uploads a photo.
const SCALE = { '20L': 1, BULK: 1, '10L': 0.86, '5L': 0.74, '2L': 0.64, '1L': 0.54, '500ml': 0.44 };
export function BottleArt({ size }) {
  const big = ['20L', 'BULK', '10L'].includes(size);
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      <g transform={`translate(50 96) scale(${SCALE[size] ?? 0.6}) translate(-50 -92)`}>
        <path d={big ? 'M42 4h16v9c0 5 20 8 20 20v53c0 4-3 6-6 6H28c-3 0-6-2-6-6V33c0-12 20-15 20-20z' : 'M43 4h14v11c0 5 11 9 11 21v50c0 4-2 6-5 6H37c-3 0-5-2-5-6V36c0-12 11-16 11-21z'} fill="#bae6fd" stroke="#0369a1" strokeWidth="2.5" />
        <path d={big ? 'M23.500 44q13-6 26.500 0t26.500 0v42c0 3-2 4.500-4.500 4.500H28c-2.500 0-4.500-1.500-4.500-4.500z' : 'M33.500 44q8-5 16.500 0t16.500 0v42c0 3-1.500 4.500-3.500 4.500H37c-2 0-3.500-1.500-3.500-4.500z'} fill="#38bdf8" />
        <rect x={big ? 42 : 43} y="1" width={big ? 16 : 14} height="7" rx="2" fill="#075985" />
      </g>
    </svg>
  );
}

export function Stepper({ value, min = 1, max, onChange, busy, name }) {
  return (
    <span className="inline-flex items-center rounded-lg border border-line" role="group" aria-label={`Quantity of ${name}`}>
      <button type="button" aria-label="Less" disabled={busy} className="p-2 disabled:opacity-40" onClick={() => onChange(value - 1 < min ? 0 : value - 1)}><Minus size={16} /></button>
      <output className="min-w-8 text-center font-bold tabular-nums">{value}</output>
      <button type="button" aria-label="More" disabled={busy || value >= max} className="p-2 disabled:opacity-40" onClick={() => onChange(value + 1)}><Plus size={16} /></button>
    </span>
  );
}

export function ProductCard({ product: p, showSupplier = true }) {
  const { user } = useAuth();
  const { cart, setItem } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const inCart = cart?.items.find((i) => i.product === p._id)?.quantity ?? 0;

  const set = async (quantity, replaceCart) => {
    if (!user) { navigate('/login', { state: { from: pathname + search } }); return; }
    if (user.role !== 'customer') { toast('Sign in with a customer account to order.', 'error'); return; }
    setBusy(true);
    try { await setItem(p._id, quantity, replaceCart); setReplace(false); } catch (e) {
      if (e.code === 'DIFFERENT_SUPPLIER') setReplace(true); else toast(e.message, 'error');
    } finally { setBusy(false); }
  };
  return (
    <article className="card flex flex-col overflow-hidden">
      <div className="h-36 bg-mist p-3">{p.imageUrl ? <img src={p.imageUrl} alt="" className="h-full w-full object-contain" loading="lazy" /> : <BottleArt size={p.size} />}</div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-bold leading-snug">{p.name}{p.size !== 'BULK' && ` ${p.size}`}</h3>
        {p.brand && <p className="text-sm text-soft">{p.brand}</p>}
        {showSupplier && <div className="mt-2 space-y-1 text-sm">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><Link to={`/suppliers/${p.supplier._id}`} className="font-semibold text-brand hover:underline">{p.supplier.businessName}</Link>{p.supplier.verified && <Verified />}<DemoBadge show={p.supplier.isDemo} /></p>
          <Rating avg={p.supplier.ratingAvg} count={p.supplier.ratingCount} />
          <p className="text-soft">{p.distanceKm} km away, about {eta(p.eta)}</p>
        </div>}
        <div className="mt-auto flex items-end justify-between gap-2 pt-4">
          <div><p className="text-lg font-bold tabular-nums">{rupees(p.pricePaise)}</p><p className={`text-sm ${p.stock <= 5 ? 'font-semibold text-amber-800' : 'text-soft'}`}>{p.stock ? `${p.stock} in stock` : 'Out of stock'}</p></div>
          {inCart ? <Stepper name={p.name} value={inCart} min={p.minOrderQty} max={p.stock} busy={busy} onChange={(n) => set(n)} /> : <Button small busy={busy} disabled={!p.stock} onClick={() => set(p.minOrderQty)} aria-label={`Add ${p.name} ${p.size} to cart`}>Add{p.minOrderQty > 1 ? ` ${p.minOrderQty}` : ''}</Button>}
        </div>
      </div>
      {replace && <Modal title="Start a new cart?" onClose={() => setReplace(false)}><p>Your cart has items from {cart?.supplier?.businessName ?? 'another supplier'}. Each order comes from one supplier, so adding this will empty the cart first.</p><div className="mt-5 flex gap-3"><Button busy={busy} onClick={() => set(p.minOrderQty, true)}>Start new cart</Button><Button variant="secondary" onClick={() => setReplace(false)}>Keep current cart</Button></div></Modal>}
    </article>
  );
}
