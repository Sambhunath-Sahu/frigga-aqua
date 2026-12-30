import { Boxes, ClipboardList, LayoutDashboard, MessageSquareWarning, Phone, Plus, Store, Truck, Users } from 'lucide-react';
import { useState } from 'react';
import { DocumentList, DocumentUpload } from '../../components/Documents.jsx';
import { Dashboard } from '../../components/Layout.jsx';
import { PointPicker } from '../../components/maps.jsx';
import { AddressText, CallLink, describe } from '../../components/order.jsx';
import { Badge, Button, Check, Empty, Field, FormError, Loaded, Modal, Note, PageTitle, Pager, Stat, Status, Tabs, TestBadge, TrendChart, useAction, useForm, WaterClass } from '../../components/ui.jsx';
import { useConfig, useData, useToast } from '../../context/index.jsx';
import { placeAt } from '../../lib/places.js';
import { PlaceFields } from '../../components/AddressForm.jsx';
import { api } from '../../lib/api.js';
import { dateTime, FLOW, fromPaise, label, litres, plural, rupees, toPaise } from '../../lib/format.js';
import { PasswordForm, VerifyEmailNote } from '../customer/Profile.jsx';

export const SupplierLayout = () => <Dashboard title="Supplier" links={[
  ['/supplier', 'Overview', LayoutDashboard], ['/supplier/orders', 'Orders', ClipboardList], ['/supplier/products', 'Products', Boxes], ['/supplier/tankers', 'Tankers', Truck],
  ['/supplier/drivers', 'Drivers', Users], ['/supplier/complaints', 'Complaints', MessageSquareWarning], ['/supplier/profile', 'Business', Store],
]} />;

const useProfile = () => useData(() => api.get('/supplier/profile'), [], { live: true });

function StatusNote({ profile: p }) {
  if (!p || p.status === 'approved') return null;
  return <Note tone={p.status === 'pending' ? 'amber' : 'red'} className="mb-6"><p className="font-semibold">{p.status === 'pending' ? 'Your business is waiting for approval. Customers cannot see it yet.' : `Your account is ${label(p.status).toLowerCase()}.`}</p>{p.statusReason && <p>{p.statusReason}</p>}{p.missingDocuments.length > 0 && <p>Still to be verified: {p.missingDocuments.map((d) => d.label).join(', ')}. <Button to="/supplier/profile" small variant="secondary" className="mt-2">Upload documents</Button></p>}</Note>;
}

export function Overview() {
  const state = useData(() => api.get('/supplier/overview'), [], { live: true });
  const profile = useProfile();
  const { busy, run } = useAction();
  const open = profile.data?.acceptingOrders;
  return (
    <>
      <PageTitle sub={profile.data?.businessName} action={profile.data && <Button variant={open ? 'secondary' : 'primary'} busy={busy === 'open'} onClick={() => run('open', async () => { await api.patch('/supplier/profile', { acceptingOrders: !open }); await profile.reload(); }, open ? 'You are now closed to new orders' : 'You are open for orders')}>{open ? 'Pause new orders' : 'Start taking orders'}</Button>}>Overview</PageTitle>
      <VerifyEmailNote /><StatusNote profile={profile.data} />
      <Loaded state={state}>{(o) => <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat name="New, needs a reply" value={o.total.pending} to="/supplier/orders" /><Stat name="Today's orders" value={o.total.today} /><Stat name="Total orders" value={o.total.total} note={`${o.orders.total} water, ${o.bookings.total} tanker`} /><Stat name="Completed" value={o.total.completed} />
          <Stat name="Revenue" value={rupees(o.revenuePaise)} note="Delivered orders" /><Stat name="Your earnings" value={rupees(o.earningsPaise)} note={o.commissionPaise ? `After ${rupees(o.commissionPaise)} commission` : 'No commission'} /><Stat name="Earnings this month" value={rupees(o.monthEarningsPaise)} /><Stat name="Rating" value={o.ratingCount ? o.ratingAvg.toFixed(1) : 'None yet'} note={o.ratingCount ? plural(o.ratingCount, 'rating') : ''} />
        </div>
        <TrendChart title="Last 14 days" rows={o.daily} /><TrendChart title="Last 6 months" rows={o.monthly} />
      </div>}</Loaded>
    </>
  );
}

const ACTION = { ACCEPTED: 'Accept', PREPARING: 'Start preparing', DRIVER_ASSIGNED: 'Assign driver', DISPATCHED: 'Mark dispatched', OUT_FOR_DELIVERY: 'Out for delivery', ARRIVED: 'Mark arrived', FILLING: 'Start filling', DELIVERED: 'Mark delivered' };

function OrderCard({ kind, o, drivers, onDone }) {
  const { demo } = useConfig();
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState('');
  const [driverId, setDriverId] = useState('');
  const flow = FLOW[kind];
  const next = flow.includes(o.status) ? flow[flow.indexOf(o.status) + 1] : null;
  const move = async (status, extra) => { if (await run(status, () => api.post(`/supplier/orders/${kind}/${o._id}/status`, { status, ...extra }), `${o.number}: ${label(status).toLowerCase()}`)) setDialog(null); onDone(); };
  const stop = o.status === 'PENDING' ? 'REJECTED' : 'CANCELLED';
  const toast = useToast();
  const driverUrl = o.trackingToken && `${window.location.origin}/drive/${o.trackingToken}`;
  const active = drivers.filter((d) => d.active);
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-lg font-bold">{describe(kind, o)}</p><p className="text-sm text-soft">{o.number}, {dateTime(o.createdAt)}</p></div>
        <div className="flex flex-col items-end gap-1"><b className="tabular-nums">{rupees(o.totalPaise)}</b><Status value={o.status} /></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2"><Status value={o.payment.status} /><TestBadge mode={o.payment.mode} />{kind === 'booking' && <Badge tone="blue">{o.deliveryType === 'scheduled' ? dateTime(o.startsAt) : 'As soon as possible'}</Badge>}{kind === 'booking' && <Badge>{o.registrationNumber}</Badge>}</div>
      <p className="mt-3 text-[15px]">{o.address.line1 ? <><b>{o.address.contactName}</b>, <AddressText a={o.address} /></> : <>{o.address.locality}, {o.address.pincode}</>} <span className="text-soft">({o.distanceKm} km)</span></p>
      {o.status === 'PENDING' && <p className="text-sm text-soft">The full address and phone number appear once you accept.</p>}
      {o.driver?.name && <p className="mt-1 text-[15px]">Driver: {o.driver.name}</p>}
      {o.closeReason && <p className="mt-1 text-[15px]">Reason: {o.closeReason}</p>}
      {o.customerConfirmedAt && <p className="mt-1 text-sm font-semibold text-emerald-800">Customer confirmed delivery</p>}
      {next && <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
        <Button small busy={busy === next} onClick={() => (next === 'DRIVER_ASSIGNED' ? setDialog('driver') : move(next))}>{ACTION[next]}</Button>
        {o.address.contactPhone && <CallLink phone={o.address.contactPhone} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:bg-mist"><Phone size={15} />Call customer</CallLink>}
        {o.address.location && <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${o.address.location.coordinates[1]},${o.address.location.coordinates[0]}`} className="inline-flex items-center rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:bg-mist">Directions</a>}
        {o.status !== 'FILLING' && <Button small variant="ghost" onClick={() => setDialog('stop')}>{stop === 'REJECTED' ? 'Reject' : 'Cannot fulfil'}</Button>}
      </div>}
      {driverUrl && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-mist p-3 text-sm"><span className="font-medium">Live tracking link for {o.driver.name}:</span>
        {!(demo && o.driver.phone.startsWith('+919000')) && <a target="_blank" rel="noreferrer" href={`https://wa.me/${o.driver.phone.slice(1)}?text=${encodeURIComponent(`Delivery ${o.number}. Open this link and share your live location: ${driverUrl}`)}`} className="rounded-lg border border-line bg-white px-3 py-1.5 font-semibold">Send on WhatsApp</a>}
        <Button small variant="secondary" onClick={() => navigator.clipboard.writeText(driverUrl).then(() => toast('Link copied', 'success'), () => toast('Could not copy. Use the WhatsApp button.', 'error'))}>Copy link</Button><a href={driverUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand">Open</a></div>}
      {dialog === 'driver' && <Modal title="Assign a driver" onClose={() => setDialog(null)}>{active.length ? <><Field label="Driver"><select value={driverId} onChange={(e) => setDriverId(e.target.value)}><option value="">Choose</option>{active.map((d) => <option key={d._id} value={d._id}>{d.name}, {d.phone}</option>)}</select></Field><Button className="mt-5 w-full" disabled={!driverId} busy={busy === 'DRIVER_ASSIGNED'} onClick={() => move('DRIVER_ASSIGNED', { driverId })}>Assign</Button></> : <><p>Add a driver first.</p><Button to="/supplier/drivers" className="mt-4">Go to drivers</Button></>}</Modal>}
      {dialog === 'stop' && <Modal title={stop === 'REJECTED' ? 'Reject this order?' : 'Cancel this order?'} onClose={() => setDialog(null)}><p className="mb-4">The customer sees your reason. Any online payment is refunded in full.</p><Field label="Reason"><input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field><Button variant="danger" className="mt-5" disabled={!reason.trim()} busy={busy === stop} onClick={() => move(stop, { reason })}>{stop === 'REJECTED' ? 'Reject order' : 'Cancel order'}</Button></Modal>}
    </li>
  );
}

export function SupplierOrders() {
  const [f, setF] = useState({ kind: 'order', state: 'new', page: 1 });
  const state = useData(() => api.page('/supplier/orders', { ...f, limit: 15 }), [f], { live: true });
  const profile = useProfile();
  return (
    <>
      <PageTitle>Orders</PageTitle>
      <div className="mb-5 flex flex-wrap gap-3">
        <Tabs label="Type" value={f.kind} onChange={(kind) => setF({ ...f, kind, page: 1 })} options={[['order', 'Drinking water'], ['booking', 'Tankers']]} />
        <Tabs label="Status" value={f.state} onChange={(s) => setF({ ...f, state: s, page: 1 })} options={[['new', 'New'], ['active', 'In progress'], ['closed', 'Closed']]} />
      </div>
      <Loaded state={state} empty={<Empty title={f.state === 'new' ? 'No new orders' : 'Nothing here'}>{f.state === 'new' ? 'This page updates by itself when an order arrives.' : ''}</Empty>}>
        {(d) => <><ul className="space-y-3">{d.items.map((o) => <OrderCard key={o._id} kind={f.kind} o={o} drivers={profile.data?.drivers ?? []} onDone={state.reload} />)}</ul><Pager meta={d.meta} onPage={(page) => setF({ ...f, page })} /></>}
      </Loaded>
    </>
  );
}

function ProductForm({ product, onClose, onDone }) {
  const { productSizes } = useConfig();
  const [uploading, setUploading] = useState(false);
  const f = useForm({ name: '', brand: '', size: '20L', description: '', stock: '', minOrderQty: 1, available: true, imageUrl: undefined, ...product, price: fromPaise(product?.pricePaise) }, async (v) => {
    const body = { name: v.name, brand: v.brand || undefined, description: v.description || undefined, size: v.size, pricePaise: toPaise(v.price), stock: Number(v.stock), minOrderQty: Number(v.minOrderQty), available: v.available, imageUrl: v.imageUrl };
    await (product ? api.patch(`/supplier/products/${product._id}`, body) : api.post('/supplier/products', body));
    onDone();
  }, { draft: `product:${product?._id ?? 'new'}` });
  const upload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    const body = new FormData(); body.append('file', file);
    try { const { url } = await api.post('/supplier/images', body); f.setValues((v) => ({ ...v, imageUrl: url })); } catch (err) { e.target.value = ''; window.setTimeout(() => f.setValues((v) => ({ ...v, imageError: err.message }))); } finally { setUploading(false); }
  };
  return (
    <Modal title={product ? 'Edit product' : 'Add a product'} onClose={onClose}><form onSubmit={f.submit} className="space-y-4">
      <Field label="Product name" error={f.errors.name}><input required placeholder="Water can" {...f.bind('name')} /></Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Size"><select {...f.bind('size')}>{productSizes.map((s) => <option key={s} value={s}>{s === 'BULK' ? 'Bulk pack' : s}</option>)}</select></Field>
        <Field label="Brand (optional)"><input {...f.bind('brand')} /></Field>
        <Field label="Price in ₹" error={f.errors.pricePaise}><input required type="number" min="1" step="0.01" inputMode="decimal" {...f.bind('price')} /></Field>
        <Field label="Stock" error={f.errors.stock}><input required type="number" min="0" step="1" {...f.bind('stock')} /></Field>
        <Field label="Smallest order"><input required type="number" min="1" step="1" {...f.bind('minOrderQty')} /></Field>
        <Field label="Photo (optional)" error={f.values.imageError}><input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} /></Field>
      </div>
      <Field label="Description (optional)"><textarea rows={2} {...f.bind('description')} /></Field>
      <Check {...f.bindCheck('available')}>Available to order</Check>
      <Note>Only list sealed packaged drinking water here. Tanker water belongs under Tankers.</Note>
      <FormError>{f.errors.form}</FormError><Button type="submit" className="w-full" busy={f.busy || uploading}>Save product</Button></form></Modal>
  );
}

export function SupplierProducts() {
  const [page, setPage] = useState(1);
  const state = useData(() => api.page('/supplier/products', { page, limit: 20 }), [page]);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const { busy, run } = useAction();
  const act = (key, fn, msg) => run(key, async () => { await fn(); await state.reload(); }, msg);
  return (
    <>
      <PageTitle action={<Button onClick={() => setEditing('new')}><Plus size={18} />Add product</Button>}>Products</PageTitle>
      <Loaded state={state} empty={<Empty title="No products yet">Add your first water can or bottle.</Empty>}>{(d) => <><ul className="card divide-y divide-line">{d.items.map((p) => (
        <li key={p._id} className="flex flex-wrap items-center gap-3 p-4">
          <span className="min-w-0 flex-1"><b>{p.name} {p.size !== 'BULK' && p.size}</b> {!p.available && <Badge>Hidden</Badge>}<span className="block text-sm text-soft">{p.brand ? `${p.brand}, ` : ''}{rupees(p.pricePaise)}, <span className={p.stock <= 5 ? 'font-semibold text-amber-800' : ''}>{p.stock} in stock</span></span></span>
          <Button small variant="ghost" busy={busy === `${p._id}a`} onClick={() => act(`${p._id}a`, () => api.patch(`/supplier/products/${p._id}`, { available: !p.available }))}>{p.available ? 'Hide' : 'Show'}</Button><Button small variant="ghost" onClick={() => setEditing(p)}>Edit</Button><Button small variant="ghost" onClick={() => setRemoving(p)}>Delete</Button>
        </li>))}</ul><Pager meta={d.meta} onPage={setPage} /></>}</Loaded>
      {editing && <ProductForm product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); state.reload(); }} />}
      {removing && <Modal title={`Delete ${removing.name}?`} onClose={() => setRemoving(null)}><p>Customers will no longer see it. Past orders are kept.</p><Button variant="danger" className="mt-5" busy={busy === 'del'} onClick={async () => { await act('del', () => api.delete(`/supplier/products/${removing._id}`), 'Product deleted'); setRemoving(null); }}>Delete product</Button></Modal>}
    </>
  );
}

function TankerForm({ tanker, onClose, onDone }) {
  const { tankerCapacities, waterSources, waterUsages } = useConfig();
  const f = useForm({ registrationNumber: '', capacityLitres: 5000, waterSource: 'borewell', waterSourceDetails: '', declaredPotable: false, usages: ['domestic'], includedKm: 5, serviceRadiusKm: 8, tripMinutes: 120, available: true, ...tanker, base: fromPaise(tanker?.basePricePaise), perKm: fromPaise(tanker?.perKmPaise ?? 0), from: tanker?.hours.from ?? 6, to: tanker?.hours.to ?? 22 }, async (v) => {
    const body = { registrationNumber: v.registrationNumber, capacityLitres: Number(v.capacityLitres), waterSource: v.waterSource, waterSourceDetails: v.waterSourceDetails, declaredPotable: v.declaredPotable, usages: v.usages, basePricePaise: toPaise(v.base), perKmPaise: toPaise(v.perKm), includedKm: Number(v.includedKm), serviceRadiusKm: Number(v.serviceRadiusKm), tripMinutes: Number(v.tripMinutes), hours: { from: Number(v.from), to: Number(v.to) }, available: v.available };
    await (tanker ? api.patch(`/supplier/tankers/${tanker._id}`, body) : api.post('/supplier/tankers', body));
    onDone();
  }, { draft: `tanker:${tanker?._id ?? 'new'}` });
  const toggle = (u) => f.setValues((v) => ({ ...v, usages: v.usages.includes(u) ? v.usages.filter((x) => x !== u) : [...v.usages, u] }));
  const num = (name, text, props) => <Field label={text} error={f.errors[name]}><input required type="number" {...props} {...f.bind(name)} /></Field>;
  return (
    <Modal wide title={tanker ? 'Edit tanker' : 'Register a tanker'} onClose={onClose}><form onSubmit={f.submit} className="space-y-5">
      {tanker?.status === 'verified' && <Note tone="amber">Changing the number, capacity, water source or potable claim sends this tanker back for verification.</Note>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Vehicle number" error={f.errors.registrationNumber}><input required placeholder="KA01AB1234" {...f.bind('registrationNumber')} /></Field>
        <Field label="Capacity"><select {...f.bind('capacityLitres')}>{tankerCapacities.map((c) => <option key={c} value={c}>{litres(c)}</option>)}</select></Field>
        <Field label="Water source"><select {...f.bind('waterSource')}>{waterSources.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
      </div>
      <Field label="Where does the water come from?" hint="Customers see this. For example: own borewell, Bellandur depot" error={f.errors.waterSourceDetails}><input required minLength={5} {...f.bind('waterSourceDetails')} /></Field>
      <Check {...f.bindCheck('declaredPotable')}>I declare this water potable. It is shown as non-potable until our team verifies a current water quality report.</Check>
      <fieldset><legend className="mb-2 text-sm font-medium">Suitable for</legend><div className="grid gap-2 sm:grid-cols-2">{waterUsages.map((u) => <Check key={u} checked={f.values.usages.includes(u)} onChange={() => toggle(u)}>{label(u)}</Check>)}</div></fieldset>
      <div className="grid gap-4 sm:grid-cols-3">{num('base', 'Price in ₹', { min: 1, step: '0.01' })}{num('includedKm', 'Km included', { min: 0, max: 40 })}{num('perKm', '₹ per extra km', { min: 0, step: '0.01' })}{num('serviceRadiusKm', 'Delivery radius in km', { min: 1, max: 40 })}{num('tripMinutes', 'Minutes per trip', { min: 30, max: 480, step: 30 })}<div className="grid grid-cols-2 gap-2">{num('from', 'From hour', { min: 0, max: 23 })}{num('to', 'To hour', { min: 1, max: 24 })}</div></div>
      <p className="text-sm text-soft">Minutes per trip is the full time a booking keeps the tanker busy, including the return. No one else can book it during that time.</p>
      <Check {...f.bindCheck('available')}>Available for booking</Check>
      <FormError>{f.errors.form}</FormError><Button type="submit" className="w-full" busy={f.busy} disabled={!f.values.usages.length}>Save tanker</Button></form></Modal>
  );
}

export function SupplierTankers() {
  const state = useData(() => api.page('/supplier/tankers', { limit: 50 }), [], { live: true });
  const [editing, setEditing] = useState(null);
  const [docsFor, setDocsFor] = useState(null);
  const { busy, run } = useAction();
  const docs = state.data?.items.find((t) => t._id === docsFor);
  return (
    <>
      <PageTitle action={<Button onClick={() => setEditing('new')}><Plus size={18} />Register tanker</Button>}>Tankers</PageTitle>
      <Loaded state={state} empty={<Empty title="No tankers yet">Register a vehicle, then upload its documents for verification.</Empty>}>{(d) => <ul className="space-y-3">{d.items.map((t) => (
        <li key={t._id} className="card p-4">
          <div className="flex flex-wrap items-center gap-2"><b className="text-lg">{t.registrationNumber}</b><Status value={t.status} /><WaterClass potable={t.potable} />{!t.available && <Badge>Off duty</Badge>}</div>
          <p className="mt-1 text-[15px]">{litres(t.capacityLitres)}, {rupees(t.basePricePaise)} for {t.includedKm} km, then {rupees(t.perKmPaise)} per km. {label(t.waterSource)}.</p>
          {t.statusReason && <p className="text-sm">{t.statusReason}</p>}{t.missingDocuments.length > 0 && <p className="text-sm font-semibold text-amber-800">Still to be verified: {t.missingDocuments.map((m) => m.label).join(', ')}</p>}
          {t.declaredPotable && !t.potable && <p className="text-sm text-amber-800">Your potable claim is not verified, so customers see non-potable.</p>}
          <div className="mt-3 flex flex-wrap gap-2"><Button small variant="secondary" onClick={() => setDocsFor(t._id)}>Documents</Button><Button small variant="secondary" onClick={() => setEditing(t)}>Edit</Button><Button small variant="ghost" busy={busy === t._id} onClick={() => run(t._id, async () => { await api.patch(`/supplier/tankers/${t._id}`, { available: !t.available }); await state.reload(); })}>{t.available ? 'Take off duty' : 'Put on duty'}</Button><Button small variant="ghost" busy={busy === `${t._id}d`} onClick={() => { if (window.confirm(`Remove ${t.registrationNumber}?`)) run(`${t._id}d`, async () => { await api.delete(`/supplier/tankers/${t._id}`); await state.reload(); }, 'Tanker removed'); }}>Remove</Button></div>
        </li>))}</ul>}</Loaded>
      {editing && <TankerForm tanker={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); state.reload(); }} />}
      {docs && <Modal wide title={`Documents for ${docs.registrationNumber}`} onClose={() => setDocsFor(null)}><DocumentUpload url={`/supplier/tankers/${docs._id}/documents`} types={['vehicle_rc', 'tanker_registration', 'water_quality_report', 'other']} onDone={() => state.reload()} /><div className="mt-4"><DocumentList documents={docs.documents} /></div></Modal>}
    </>
  );
}

export function SupplierDrivers() {
  const state = useProfile();
  const { busy, run } = useAction();
  const f = useForm({ name: '', phone: '', licenceNumber: '' }, async (v) => { await api.post('/supplier/drivers', { ...v, licenceNumber: v.licenceNumber || undefined }); f.setValues({ name: '', phone: '', licenceNumber: '' }); state.reload(); });
  return (
    <>
      <PageTitle sub="Customers see the driver's name and number once assigned.">Drivers</PageTitle>
      <form onSubmit={f.submit} className="card mb-6 grid gap-4 bg-mist p-4 sm:grid-cols-3"><Field label="Name" error={f.errors.name}><input required {...f.bind('name')} /></Field><Field label="Mobile number" error={f.errors.phone}><input required type="tel" {...f.bind('phone')} /></Field><Field label="Licence number (optional)"><input {...f.bind('licenceNumber')} /></Field><div className="space-y-2 sm:col-span-3"><FormError>{f.errors.form}</FormError><Button type="submit" busy={f.busy}>Add driver</Button></div></form>
      <Loaded state={state}>{(p) => (p.drivers.length ? <ul className="card divide-y divide-line">{p.drivers.map((d) => <li key={d._id} className="flex items-center justify-between gap-3 p-4"><span><b>{d.name}</b> {!d.active && <Badge>Inactive</Badge>}<span className="block text-sm text-soft">{d.phone}{d.licenceNumber && `, ${d.licenceNumber}`}</span></span><Button small variant="ghost" busy={busy === d._id} onClick={() => run(d._id, async () => { await api.put(`/supplier/drivers/${d._id}`, { name: d.name, phone: d.phone, licenceNumber: d.licenceNumber, active: !d.active }); await state.reload(); })}>{d.active ? 'Deactivate' : 'Activate'}</Button></li>)}</ul> : <Empty title="No drivers yet" />)}</Loaded>
    </>
  );
}

function Respond({ c, onDone }) {
  const f = useForm({ supplierResponse: '' }, async (v) => { await api.post(`/supplier/complaints/${c._id}/respond`, v); onDone(); });
  return <form onSubmit={f.submit} className="mt-3 space-y-2"><Field label="Your reply" error={f.errors.supplierResponse}><textarea rows={2} required minLength={5} {...f.bind('supplierResponse')} /></Field><FormError>{f.errors.form}</FormError><Button small type="submit" busy={f.busy}>Send reply</Button></form>;
}
export function SupplierComplaints() {
  const [page, setPage] = useState(1);
  const state = useData(() => api.page('/supplier/complaints', { page }), [page], { live: true });
  return <><PageTitle>Complaints</PageTitle><Loaded state={state} empty={<Empty title="No complaints" />}>{(d) => <><ul className="space-y-3">{d.items.map((c) => <li key={c._id} className="card p-4"><p className="flex flex-wrap justify-between gap-2"><b>{label(c.category)} on {c.targetNumber}</b><Status value={c.status} /></p><p className="mt-1">{c.description}</p>{c.supplierResponse ? <p className="mt-2 rounded-lg bg-mist p-3"><b>You replied:</b> {c.supplierResponse}</p> : ['open', 'in_review'].includes(c.status) && <Respond c={c} onDone={state.reload} />}{c.resolution && <p className="mt-2"><b>Outcome:</b> {c.resolution}</p>}</li>)}</ul><Pager meta={d.meta} onPage={setPage} /></>}</Loaded></>;
}

function BusinessForm({ p, onSaved }) {
  const { states } = useConfig();
  const toast = useToast();
  const [lng, lat] = p.location.coordinates;
  const f = useForm({ businessName: p.businessName, address: p.address, locality: p.locality, ...placeAt(states, { city: p.city, state: p.state }, { lat, lng }), serviceRadiusKm: p.serviceRadiusKm, prepMinutes: p.prepMinutes, fee: fromPaise(p.deliveryFeePaise), free: fromPaise(p.freeDeliveryAbovePaise), codSupported: p.codSupported, upiId: p.upiId ?? '', ...p.services, point: { lat, lng } }, async (v) => {
    await api.patch('/supplier/profile', { businessName: v.businessName, address: v.address, locality: v.locality, city: v.city, state: v.state, serviceRadiusKm: Number(v.serviceRadiusKm), prepMinutes: Number(v.prepMinutes), deliveryFeePaise: toPaise(v.fee), freeDeliveryAbovePaise: v.free === '' ? null : toPaise(v.free), codSupported: v.codSupported, upiId: v.upiId.trim(), services: { drinkingWater: v.drinkingWater, tankerWater: v.tankerWater }, lat: v.point.lat, lng: v.point.lng });
    toast('Business details saved', 'success'); onSaved();
  }, { draft: 'business' });
  return (
    <form onSubmit={f.submit} className="card space-y-4 p-5"><h2 className="text-lg font-bold">Business details</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" error={f.errors.businessName}><input required {...f.bind('businessName')} /></Field><PlaceFields f={f} />
        <Field label="Address" error={f.errors.address} className="sm:col-span-2"><input required {...f.bind('address')} /></Field>
        <Field label="Delivery radius in km"><input type="number" min="1" max="40" required {...f.bind('serviceRadiusKm')} /></Field><Field label="Minutes to prepare an order" hint="Used in the customer's estimate"><input type="number" min="5" max="240" required {...f.bind('prepMinutes')} /></Field>
        <Field label="Delivery fee in ₹, water orders"><input type="number" min="0" step="0.01" {...f.bind('fee')} /></Field><Field label="Free delivery above ₹" hint="Leave empty to always charge the fee"><input type="number" min="0" step="0.01" {...f.bind('free')} /></Field>
        <Field label="Your UPI ID (optional)" hint="Customers can pay you by Google Pay, PhonePe or any UPI app at the door. Check it carefully: the money goes straight there." error={f.errors.upiId} className="sm:col-span-2"><input placeholder="name@bank" autoCapitalize="none" {...f.bind('upiId')} /></Field>
      </div>
      <div className="space-y-2"><Check {...f.bindCheck('drinkingWater')}>Drinking water</Check><Check {...f.bindCheck('tankerWater')}>Water tankers</Check><Check {...f.bindCheck('codSupported')}>Accept payment on delivery</Check></div>
      <PointPicker value={f.values.point} onChange={(point) => f.setValues((v) => placeAt(states, v, point))} />
      <FormError>{f.errors.form}</FormError><Button type="submit" busy={f.busy}>Save details</Button>
    </form>
  );
}
export function SupplierProfile() {
  const state = useProfile();
  return (
    <>
      <PageTitle>Business and documents</PageTitle>
      <Loaded state={state}>{(p) => <div className="space-y-6"><StatusNote profile={p} />
        <section className="card space-y-4 p-5"><h2 className="flex items-center gap-3 text-lg font-bold">Verification documents <Status value={p.status} /></h2><DocumentUpload url="/supplier/documents" types={[...new Set([...p.missingDocuments.map((d) => d.type), 'identity_proof', 'business_registration', 'fssai_licence', 'gst_certificate', 'other'])]} onDone={() => state.reload()} /><DocumentList documents={p.documents} /></section>
        <BusinessForm key={p.updatedAt} p={p} onSaved={state.reload} /><PasswordForm />
      </div>}</Loaded>
    </>
  );
}
