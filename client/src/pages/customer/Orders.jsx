import { Phone, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TrackMap } from '../../components/maps.jsx';
import { UpiAtDoor } from '../../components/Checkout.jsx';
import { AddressText, CallLink, describe, Tracker } from '../../components/order.jsx';
import { Button, Empty, Field, FormError, Loaded, Modal, Note, PageTitle, Pager, Stars, Status, Tabs, TestBadge, useAction, useForm, WaterClass } from '../../components/ui.jsx';
import { place } from '../Suppliers.jsx';
import { useCart, useData } from '../../context/index.jsx';
import { api } from '../../lib/api.js';
import { canCancel, dateTime, eta, isOpen, label, litres, rupees, timeOnly } from '../../lib/format.js';
import { payWithRazorpay } from '../../lib/payment.js';

export default function Orders() {
  const [params, setParams] = useSearchParams();
  const kind = params.get('kind') === 'booking' ? 'booking' : 'order';
  const page = Number(params.get('page')) || 1;
  const state = useData(() => api.page('/customer/orders', { kind, page, limit: 10 }), [kind, page], { live: true });
  return (
    <div className="wrap max-w-3xl py-8">
      <PageTitle>My orders</PageTitle>
      <Tabs label="Order type" value={kind} onChange={(k) => setParams({ kind: k })} options={[['order', 'Drinking water'], ['booking', 'Tanker bookings']]} />
      <div className="mt-5"><Loaded state={state} empty={<Empty title={kind === 'order' ? 'No water orders yet' : 'No tanker bookings yet'} action={<Button to={kind === 'order' ? '/water' : '/tankers'}>{kind === 'order' ? 'Order water' : 'Book a tanker'}</Button>} />}>
        {(d) => <><ul className="space-y-3">{d.items.map((o) => <li key={o._id}><Link to={`/orders/${kind}/${o._id}`} className="card flex flex-wrap items-center justify-between gap-3 p-4 hover:border-brand"><span className="min-w-0 flex-1"><b className="block">{describe(kind, o)}</b><span className="text-sm text-soft">{o.supplier.businessName}, {dateTime(o.createdAt)}, {o.number}</span></span><span className="flex flex-col items-end gap-1"><b className="tabular-nums">{rupees(o.totalPaise)}</b><Status value={o.status} />{o.status === 'DELIVERED' && !o.reviewed && <span className="flex items-center gap-1 text-sm font-semibold text-amber-800"><Star size={15} className="fill-amber-400 text-amber-400" />Rate this delivery</span>}</span></Link></li>)}</ul><Pager meta={d.meta} onPage={(p) => setParams({ kind, page: p })} /></>}
      </Loaded></div>
    </div>
  );
}

function ReviewForm({ url, onDone }) {
  const f = useForm({ rating: 0, comment: '' }, async (v) => { if (!v.rating) throw new Error('Choose a rating'); await api.post(`${url}/review`, { rating: v.rating, comment: v.comment || undefined }); onDone(); });
  return (
    <form onSubmit={f.submit} className="space-y-3">
      <div role="radiogroup" aria-label="Rating" className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={f.values.rating === n} aria-label={`${n} out of 5`} onClick={() => f.setValues((v) => ({ ...v, rating: n }))}><Star size={30} className={n <= f.values.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'} /></button>)}</div>
      <Field label="Comment (optional)"><textarea rows={2} maxLength={1000} {...f.bind('comment')} /></Field>
      <FormError>{f.errors.form}</FormError><Button type="submit" small busy={f.busy}>Submit rating</Button>
    </form>
  );
}
const CATEGORIES = ['water_quality', 'late_delivery', 'not_delivered', 'short_quantity', 'overcharged', 'behaviour', 'payment', 'other'];
function ComplaintDialog({ url, onClose, onDone }) {
  const f = useForm({ category: 'water_quality', description: '' }, async (v) => { await api.post(`${url}/complaints`, v); onDone(); }, { draft: `complaint:${url}` });
  return (
    <Modal title="Raise a complaint" onClose={onClose}><form onSubmit={f.submit} className="space-y-4">
      <Field label="What went wrong?"><select {...f.bind('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field>
      <Field label="Tell us what happened" hint="At least 10 characters. Our team and the supplier will see this." error={f.errors.description}><textarea required minLength={10} maxLength={2000} rows={4} {...f.bind('description')} /></Field>
      <FormError>{f.errors.form}</FormError><Button type="submit" busy={f.busy} className="w-full">Send complaint</Button></form></Modal>
  );
}

export function OrderDetail() {
  const { kind, id } = useParams();
  const url = `/customer/orders/${kind}/${id}`;
  const state = useData(() => api.get(url), [url], { live: 'location' });
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState('');
  const { setItem } = useCart();
  const navigate = useNavigate();
  const again = (items) => run('again', async () => { for (const i of items) await setItem(i.product, i.quantity, true); navigate('/cart'); });
  const act = (key, fn, msg) => run(key, async () => { const r = await fn(); await state.reload(); return r; }, msg);
  return (
    <div className="wrap max-w-4xl py-8">
      <Loaded state={state}>{(o) => (
        <>
          <PageTitle sub={`${o.number}, placed ${dateTime(o.createdAt)}`} action={<Status value={o.status} />}>{kind === 'order' ? 'Water order' : 'Tanker booking'}</PageTitle>
          <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
            <div className="space-y-6">
              {o.status === 'PAYMENT_PENDING' && <Note tone="amber"><p className="font-semibold">Pay before {timeOnly(o.paymentExpiresAt)} to confirm this order.</p><p className="text-sm">We are holding it for you. The supplier sees it once payment is verified.</p><Button small className="mt-2" busy={busy === 'pay'} onClick={() => act('pay', async () => { const r = await payWithRazorpay(await api.post(`${url}/pay`)); if (r === 'dismissed') throw new Error('Payment not completed'); }, 'Payment verified')}>Pay {rupees(o.totalPaise)}</Button></Note>}
              {o.status === 'DELIVERED' && !o.customerConfirmedAt && <Note tone="green"><p className="font-semibold">Did you receive this?</p><Button small className="mt-2" busy={busy === 'confirm'} onClick={() => act('confirm', () => api.post(`${url}/confirm`), 'Thank you for confirming')}>Yes, confirm delivery</Button></Note>}
              <section className="card p-5"><Tracker kind={kind} status={o.status} history={o.history} />{isOpen(o.status) && o.eta && !o.tracking?.eta && <p className="mt-4 border-t border-line pt-3 text-[15px]">Estimated {eta(o.eta)} from when it was placed. <span className="text-soft">This depends on traffic and the supplier's other orders.</span></p>}{o.startsAt && o.deliveryType === 'scheduled' && <p className="mt-4 border-t border-line pt-3 text-[15px]">Scheduled for <b>{dateTime(o.startsAt)}</b></p>}</section>
              {o.tracking && <section className="card space-y-3 p-5"><h2 className="text-lg font-bold">Live location</h2>
                <p className="text-[15px]">{o.tracking.stale ? <>Last seen <b>{o.tracking.distanceKm} km</b> away at {timeOnly(o.tracking.at)}. The driver's phone has not updated since.</> : <><b>{o.tracking.distanceKm} km</b> from your address{o.tracking.eta && <>, about <b>{eta(o.tracking.eta)}</b> away</>}. Updated {timeOnly(o.tracking.at)}.</>}</p>
                <TrackMap driver={o.tracking} home={{ lat: o.address.location.coordinates[1], lng: o.address.location.coordinates[0] }} /><p className="text-sm text-soft">Distance is in a straight line. The time allows for roads and traffic, but is an estimate.</p></section>}
              {o.payment.status === 'cod_due' && o.supplier.upiId && !['PENDING'].includes(o.status) && <UpiAtDoor order={o} upiId={o.supplier.upiId} name={o.supplier.businessName} />}
              {!o.tracking && ['DISPATCHED', 'OUT_FOR_DELIVERY'].includes(o.status) && <Note>On the way. The live map appears here when the driver shares their location.</Note>}
              {o.driver?.name && isOpen(o.status) && <section className="card flex items-center justify-between p-4"><span><span className="block text-sm text-soft">Driver</span><b>{o.driver.name}</b></span><CallLink phone={o.driver.phone} className="flex items-center gap-2 rounded-lg bg-mist px-3 py-2 font-semibold text-brand"><Phone size={16} />Call</CallLink></section>}
              {o.status === 'DELIVERED' && <section className="card p-5"><h2 className="mb-2 font-bold">{o.review ? 'Your rating' : 'Rate the supplier'}</h2>{o.review ? <><Stars value={o.review.rating} size={22} />{o.review.comment && <p className="mt-1">{o.review.comment}</p>}</> : <ReviewForm url={url} onDone={state.reload} />}</section>}
              {o.complaints.map((c) => <section key={c._id} className="card p-5"><p className="flex items-center justify-between"><b>Complaint {c.number}</b><Status value={c.status} /></p><p className="mt-1 text-sm text-soft">{label(c.category)}</p><p className="mt-1">{c.description}</p>{c.supplierResponse && <p className="mt-2 rounded-lg bg-mist p-3 text-[15px]"><b>Supplier:</b> {c.supplierResponse}</p>}{c.resolution && <p className="mt-2 rounded-lg bg-emerald-50 p-3 text-[15px]"><b>Outcome:</b> {c.resolution}</p>}</section>)}
            </div>
            <div className="space-y-6">
              <section className="card p-5"><h2 className="font-bold">{o.supplier.businessName}</h2><p className="text-sm text-soft">{place(o.supplier)}, {o.distanceKm} km away</p>{!['PAYMENT_PENDING', 'PENDING'].includes(o.status) && <CallLink phone={o.supplier.phone} className="mt-2 inline-flex items-center gap-2 font-semibold text-brand"><Phone size={16} />Call supplier</CallLink>}
                <dl className="mt-4 space-y-1.5 border-t border-line pt-3 text-[15px]">
                  {kind === 'order' ? o.items.map((i) => <div key={i.product} className="flex justify-between gap-3"><dt>{i.quantity} × {i.name} {i.size !== 'BULK' && i.size}</dt><dd className="tabular-nums">{rupees(i.linePaise)}</dd></div>) : <div className="flex justify-between"><dt>{litres(o.capacityLitres)} tanker</dt><dd className="tabular-nums">{rupees(o.basePricePaise)}</dd></div>}
                  {(o.deliveryPaise > 0 || o.distancePricePaise > 0) && <div className="flex justify-between"><dt>{kind === 'order' ? 'Delivery' : 'Distance'}</dt><dd className="tabular-nums">{rupees(o.deliveryPaise || o.distancePricePaise)}</dd></div>}
                  <div className="flex justify-between border-t border-line pt-1.5 font-bold"><dt>Total</dt><dd className="tabular-nums">{rupees(o.totalPaise)}</dd></div>
                </dl>
                <p className="mt-3 flex flex-wrap gap-2"><Status value={o.payment.status} /><TestBadge mode={o.payment.mode} /></p>
              </section>
              {kind === 'booking' && <section className="card space-y-2 p-5 text-[15px]"><WaterClass potable={o.potableVerified} /><p>Source: {label(o.waterSource)}. {o.waterSourceDetails}</p><p>Vehicle {o.registrationNumber}</p><p>For {label(o.usage).toLowerCase()}</p></section>}
              <section className="card p-5 text-[15px]"><h2 className="mb-1 font-bold">Deliver to</h2><AddressText a={o.address} /></section>
              <div className="flex flex-wrap gap-2">
                {kind === 'order' && !isOpen(o.status) && <Button small busy={busy === 'again'} onClick={() => again(o.items)}>Order again</Button>}
                {canCancel(kind, o.status) && <Button small variant="secondary" onClick={() => setDialog('cancel')}>Cancel</Button>}
                {!['PAYMENT_PENDING', 'EXPIRED'].includes(o.status) && <Button small variant="secondary" onClick={() => setDialog('complaint')}>Raise a complaint</Button>}
              </div>
            </div>
          </div>
          {dialog === 'cancel' && <Modal title="Cancel this order?" onClose={() => setDialog(null)}><p className="mb-4">{o.payment.status === 'paid' ? `We will refund ${rupees(o.totalPaise)} to your original payment method.` : 'Nothing has been charged.'}</p><Field label="Reason (optional)"><input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field><div className="mt-5 flex gap-3"><Button variant="danger" busy={busy === 'cancel'} onClick={async () => { await act('cancel', () => api.post(`${url}/cancel`, { reason: reason || undefined }), 'Order cancelled'); setDialog(null); }}>Cancel order</Button><Button variant="secondary" onClick={() => setDialog(null)}>Keep it</Button></div></Modal>}
          {dialog === 'complaint' && <ComplaintDialog url={url} onClose={() => setDialog(null)} onDone={() => { setDialog(null); state.reload(); }} />}
        </>
      )}</Loaded>
    </div>
  );
}
