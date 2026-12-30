import { ClipboardList, CreditCard, History, LayoutDashboard, MessageSquareWarning, Plus, ShieldCheck, Store, Truck, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DocumentList, DocumentUpload } from '../../components/Documents.jsx';
import { Dashboard } from '../../components/Layout.jsx';
import { CoverageMap } from '../../components/maps.jsx';
import { describe } from '../../components/order.jsx';
import { Badge, Button, DemoBadge, Empty, Field, Loaded, Modal, Note, PageTitle, Pager, Stat, Status, Tabs, TestBadge, TrendChart, useAction, WaterClass } from '../../components/ui.jsx';
import { useData, useToast } from '../../context/index.jsx';
import { SupplierForm } from '../Auth.jsx';
import { api } from '../../lib/api.js';
import { dateOnly, dateTime, isOpen, label, litres, plural, rupees } from '../../lib/format.js';

export const AdminLayout = () => <Dashboard title="Admin" links={[
  ['/admin', 'Overview', LayoutDashboard], ['/admin/suppliers', 'Suppliers', Store], ['/admin/tankers', 'Tankers', Truck], ['/admin/compliance', 'Compliance', ShieldCheck], ['/admin/orders', 'Orders', ClipboardList],
  ['/admin/complaints', 'Complaints', MessageSquareWarning], ['/admin/customers', 'Customers', Users], ['/admin/payments', 'Payments', CreditCard], ['/admin/audit', 'Audit log', History],
]} />;

const Search = ({ onSearch, placeholder }) => <form onSubmit={(e) => { e.preventDefault(); onSearch(new FormData(e.target).get('q').trim() || undefined); }} className="flex gap-2"><input name="q" type="search" aria-label={placeholder} placeholder={placeholder} className="input !w-60" /><Button type="submit" variant="secondary">Search</Button></form>;
const Table = ({ head, children }) => <div className="card overflow-x-auto"><table className="w-full text-left text-[15px]"><thead className="border-b border-line bg-mist text-sm"><tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-semibold">{h}</th>)}</tr></thead><tbody className="divide-y divide-line [&_td]:px-4 [&_td]:py-3 [&_td]:align-top">{children}</tbody></table></div>;

/** Every list here is filter + table + pages, so they share one hook. */
function useList(url, initial, opts = { live: true }) {
  const [f, setF] = useState({ page: 1, ...initial });
  const state = useData(() => api.page(url, { ...f, limit: 20 }), [f], opts);
  return { f, state, filter: (x) => setF((v) => ({ ...v, page: 1, ...x })), pager: <Pager meta={state.data?.meta} onPage={(page) => setF((v) => ({ ...v, page }))} /> };
}

function ReasonDialog({ title, text, action, onClose, onSubmit, optional }) {
  const [reason, setReason] = useState('');
  const { busy, run } = useAction();
  return <Modal title={title} onClose={onClose}>{text && <p className="mb-4">{text}</p>}<Field label={optional ? 'Reason (optional)' : 'Reason'}><textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field><Button variant="danger" className="mt-5" busy={busy === 'go'} disabled={!optional && !reason.trim()} onClick={async () => { if (await run('go', () => onSubmit(reason.trim() || undefined))) onClose(); }}>{action}</Button></Modal>;
}

export function AdminOverview() {
  const state = useData(() => api.get('/admin/overview'), [], { live: true });
  return <><PageTitle>Overview</PageTitle><Loaded state={state}>{(o) => <div className="space-y-6">
    {o.attention.failedRefunds > 0 && <Note tone="red"><Link to="/admin/payments" className="font-semibold underline">{plural(o.attention.failedRefunds, 'refund')} failed. Open Payments to retry.</Link></Note>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat name="Suppliers to review" value={o.attention.pendingSuppliers} to="/admin/suppliers" /><Stat name="Tankers to verify" value={o.attention.pendingTankers} to="/admin/tankers" /><Stat name="Open complaints" value={o.attention.openComplaints} to="/admin/complaints" /><Stat name="Active deliveries" value={o.total.active} to="/admin/orders" />
      <Stat name="Customers" value={o.customers} /><Stat name="Suppliers" value={o.suppliers} note={`${o.activeSuppliers} approved`} /><Stat name="Water orders" value={o.orders.total} note={`${o.orders.completed} delivered`} /><Stat name="Tanker bookings" value={o.bookings.total} note={`${o.bookings.completed} delivered`} />
      <Stat name="Completed" value={o.total.completed} /><Stat name="Cancelled or declined" value={o.total.failed} /><Stat name="Delivered value" value={rupees(o.grossPaise)} /><Stat name="Platform revenue" value={rupees(o.platformRevenuePaise)} note={`${rupees(o.monthPlatformRevenuePaise)} this month`} />
    </div>
    {o.testPayments > 0 && <Note tone="amber">These figures include orders paid with test transactions ({o.testPayments}). No real money moved for them.</Note>}
    <TrendChart title="Last 14 days" rows={o.daily} /><TrendChart title="Last 6 months" rows={o.monthly} /></div>}</Loaded></>;
}

export function AdminSuppliers() {
  const { f, state, filter, pager } = useList('/admin/suppliers', { status: 'pending' });
  return <><PageTitle action={<div className="flex flex-wrap gap-2"><Search placeholder="Name or phone" onSearch={(q) => filter({ q, status: undefined })} /><Button to="/admin/suppliers/new"><Plus size={18} />Add supplier</Button></div>}>Suppliers</PageTitle>
    <Tabs label="Status" value={f.status ?? ''} onChange={(s) => filter({ status: s || undefined })} options={[['pending', 'To review'], ['approved', 'Approved'], ['suspended', 'Suspended'], ['rejected', 'Rejected'], ['', 'All']]} />
    <div className="mt-5"><Loaded state={state} empty={<Empty title="No suppliers here" />}>{(d) => <Table head={['Business', 'Services', 'Status', 'Applied', 'Still to verify']}>{d.items.map((s) => <tr key={s._id}><td><Link to={`/admin/suppliers/${s._id}`} className="font-semibold text-brand hover:underline">{s.businessName}</Link> <DemoBadge show={s.isDemo} /><span className="block text-sm text-soft">{s.ownerName}, {s.locality}</span></td><td>{[s.services.drinkingWater && 'Water', s.services.tankerWater && 'Tankers'].filter(Boolean).join(', ')}</td><td><Status value={s.status} /></td><td className="whitespace-nowrap">{dateOnly(s.createdAt)}</td><td>{s.missingDocuments.map((m) => m.label).join(', ') || 'Nothing'}</td></tr>)}</Table>}</Loaded>{pager}</div></>;
}

export function AdminNewSupplier() {
  const navigate = useNavigate();
  const toast = useToast();
  return <><PageTitle sub="Creates their sign-in and business record. Then add their documents and verify them, as for any other supplier.">Add a supplier</PageTitle>
    <div className="card max-w-2xl p-5"><SupplierForm byAdmin onSubmit={async (body) => { const s = await api.post('/admin/suppliers', body); toast('Supplier added. Upload their documents next.', 'success'); navigate(`/admin/suppliers/${s._id}`, { replace: true }); }} /></div></>;
}

export function AdminSupplier() {
  const { id } = useParams();
  const state = useData(() => api.get(`/admin/suppliers/${id}`), [id], { live: true });
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState(null);
  const decide = async (status, reason) => { await api.post(`/admin/suppliers/${id}/decision`, { status, reason }); await state.reload(); };
  return <Loaded state={state}>{(s) => <>
    <PageTitle sub={`${s.ownerName}, ${label(s.businessType).toLowerCase()}`} action={<div className="flex gap-2">
      {s.status !== 'approved' && <Button busy={busy === 'ok'} disabled={s.missingDocuments.length > 0} onClick={() => run('ok', () => decide('approved'), 'Supplier approved')}>Approve</Button>}
      {s.status === 'pending' && <Button variant="secondary" onClick={() => setDialog('rejected')}>Reject</Button>}{s.status === 'approved' && <Button variant="danger" onClick={() => setDialog('suspended')}>Suspend</Button>}</div>}>
      <span className="flex flex-wrap items-center gap-3">{s.businessName}<Status value={s.status} /><DemoBadge show={s.isDemo} /></span></PageTitle>
    {s.missingDocuments.length > 0 && <Note tone="amber" className="mb-5">Cannot be approved until these are verified: {s.missingDocuments.map((m) => m.label).join(', ')}</Note>}
    {s.statusReason && <Note className="mb-5">{s.statusReason}</Note>}
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="card p-5"><h2 className="mb-2 text-lg font-bold">Documents</h2><p className="mb-2 text-sm text-soft">Check each number on the issuing authority's own website before you verify it.</p><DocumentList documents={s.documents} onReview={async (docId, body) => { await api.post(`/admin/suppliers/${id}/documents/${docId}`, body); await state.reload(); }} /><details className="mt-4"><summary className="font-semibold text-brand">Upload a document for this supplier</summary><div className="mt-3"><DocumentUpload url={`/admin/suppliers/${id}/documents`} types={[...new Set([...s.missingDocuments.map((m) => m.type), 'identity_proof', 'business_registration', 'fssai_licence', 'gst_certificate', 'other'])]} onDone={() => state.reload()} /></div></details></section>
      <div className="space-y-6"><section className="card p-5 text-[15px]"><h2 className="mb-2 text-lg font-bold">Business</h2><p>{s.address}</p><p>{s.phone}, {s.email}</p><p>Delivers up to {s.serviceRadiusKm} km</p></section><CoverageMap suppliers={[s]} /></div>
    </div>
    {s.tankers.length > 0 && <section className="mt-6"><h2 className="mb-3 text-lg font-bold">Tankers</h2><ul className="card divide-y divide-line">{s.tankers.map((t) => <li key={t._id} className="flex items-center justify-between p-4"><span><b>{t.registrationNumber}</b>, {litres(t.capacityLitres)}</span><Status value={t.status} /></li>)}</ul></section>}
    {s.complaints.length > 0 && <section className="mt-6"><h2 className="mb-3 text-lg font-bold">Complaints</h2><ul className="card divide-y divide-line">{s.complaints.map((c) => <li key={c._id} className="flex items-center justify-between gap-3 p-4"><span><b>{label(c.category)}</b>: {c.description}</span><Status value={c.status} /></li>)}</ul></section>}
    {dialog && <ReasonDialog title={dialog === 'rejected' ? 'Reject this application?' : 'Suspend this supplier?'} text={dialog === 'suspended' ? 'They disappear from search at once. Orders already accepted stay open.' : 'The supplier sees this reason.'} action={dialog === 'rejected' ? 'Reject' : 'Suspend'} onClose={() => setDialog(null)} onSubmit={(r) => decide(dialog, r)} />}
  </>}</Loaded>;
}

export function AdminTankers() {
  const { f, state, filter, pager } = useList('/admin/tankers', { status: 'pending' });
  const { busy, run } = useAction();
  const [open, setOpen] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const post = async (path, body) => { await api.post(`/admin/tankers/${path}`, body); await state.reload(); };
  return <><PageTitle action={<Search placeholder="Vehicle number" onSearch={(q) => filter({ q, status: undefined })} />}>Tankers</PageTitle>
    <Tabs label="Status" value={f.status ?? ''} onChange={(s) => filter({ status: s || undefined })} options={[['pending', 'To verify'], ['verified', 'Verified'], ['rejected', 'Rejected'], ['', 'All']]} />
    <div className="mt-5"><Loaded state={state} empty={<Empty title="No tankers here" />}>{(d) => <ul className="space-y-3">{d.items.map((t) => <li key={t._id} className="card p-4">
      <div className="flex flex-wrap items-center gap-2"><b className="text-lg">{t.registrationNumber}</b><Status value={t.status} /><WaterClass potable={t.potable} /></div>
      <p className="mt-1 text-[15px]"><Link className="font-semibold text-brand" to={`/admin/suppliers/${t.supplier._id}`}>{t.supplier.businessName}</Link>, {litres(t.capacityLitres)}, {label(t.waterSource).toLowerCase()}: {t.waterSourceDetails}</p>
      <p className="text-sm">Supplier declares: <b>{t.declaredPotable ? 'potable' : 'non-potable'}</b></p>
      {t.missingDocuments.length > 0 && <p className="text-sm text-amber-800">Still to verify: {t.missingDocuments.map((m) => m.label).join(', ')}</p>}
      <div className="mt-3 flex flex-wrap gap-2"><Button small variant="secondary" aria-expanded={open === t._id} onClick={() => setOpen(open === t._id ? null : t._id)}>{open === t._id ? 'Hide documents' : `Documents (${t.documents.length})`}</Button>
        {t.status !== 'verified' && <Button small busy={busy === t._id} disabled={t.missingDocuments.length > 0} onClick={() => run(t._id, () => post(`${t._id}/decision`, { status: 'verified' }), 'Tanker verified')}>Verify tanker</Button>}{t.status !== 'rejected' && <Button small variant="ghost" onClick={() => setRejecting(t)}>Reject</Button>}
        {t.declaredPotable && <Button small variant={t.potable ? 'ghost' : 'secondary'} busy={busy === `${t._id}p`} onClick={() => run(`${t._id}p`, () => post(`${t._id}/potability`, { potable: !t.potable }), t.potable ? 'Potable label removed' : 'Potable label granted')}>{t.potable ? 'Remove potable label' : 'Grant potable label'}</Button>}</div>
      {open === t._id && <div className="mt-3 border-t border-line pt-2"><DocumentList documents={t.documents} onReview={(docId, body) => post(`${t._id}/documents/${docId}`, body)} /></div>}
    </li>)}</ul>}</Loaded>{pager}</div>
    {rejecting && <ReasonDialog title={`Reject ${rejecting.registrationNumber}?`} action="Reject" onClose={() => setRejecting(null)} onSubmit={(reason) => post(`${rejecting._id}/decision`, { status: 'rejected', reason })} />}</>;
}

export function AdminCompliance() {
  const state = useData(() => api.get('/admin/compliance'), []);
  return <><PageTitle sub="Verified documents that have expired or will within 30 days. Suppliers and tankers with an expired required document are hidden from customers automatically.">Compliance</PageTitle><Loaded state={state} empty={<Empty title="Nothing is about to expire" />}>{(rows) => <Table head={['Holder', 'Document', 'Valid until', '']}>{rows.map((r) => <tr key={`${r.holder}${r.type}${r.expiresAt}`}><td><Link className="font-semibold text-brand" to={`/admin/suppliers/${r.supplierId}`}>{r.holder}</Link></td><td>{r.label}</td><td className="whitespace-nowrap">{dateOnly(r.expiresAt)}</td><td><Badge tone={r.expired ? 'red' : 'amber'}>{r.expired ? 'Expired' : 'Expiring soon'}</Badge></td></tr>)}</Table>}</Loaded></>;
}

export function AdminOrders() {
  const { f, state, filter, pager } = useList('/admin/orders', { kind: 'order', state: 'active' });
  const [cancelling, setCancelling] = useState(null);
  return <><PageTitle action={<Search placeholder="Order number" onSearch={(q) => filter({ q, state: 'all' })} />}>Orders</PageTitle>
    <div className="mb-5 flex flex-wrap gap-3"><Tabs label="Type" value={f.kind} onChange={(kind) => filter({ kind })} options={[['order', 'Drinking water'], ['booking', 'Tankers']]} /><Tabs label="Status" value={f.state} onChange={(s) => filter({ state: s })} options={[['active', 'Active'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled'], ['all', 'All']]} /></div>
    <Loaded state={state} empty={<Empty title="No orders here" />}>{(d) => <Table head={['Order', 'Customer', 'Supplier', 'Total', 'Status', '']}>{d.items.map((o) => <tr key={o._id}><td><b>{o.number}</b><span className="block text-sm text-soft">{describe(f.kind, o)}</span><span className="text-sm text-soft">{dateTime(o.createdAt)}</span></td><td>{o.customer.name}<span className="block text-sm text-soft">{o.customer.phone}</span></td><td>{o.supplier.businessName}<span className="block text-sm text-soft">{o.supplier.phone}</span></td><td className="tabular-nums">{rupees(o.totalPaise)}<span className="mt-1 flex flex-col items-start gap-1"><Status value={o.payment.status} /><TestBadge mode={o.payment.mode} /></span></td><td><Status value={o.status} />{o.closeReason && <span className="mt-1 block text-sm text-soft">{o.closeReason}</span>}</td><td>{isOpen(o.status) && o.status !== 'FILLING' && <Button small variant="ghost" onClick={() => setCancelling(o)}>Cancel</Button>}</td></tr>)}</Table>}</Loaded>{pager}
    {cancelling && <ReasonDialog title={`Cancel ${cancelling.number}?`} text="Both sides are told, and any online payment is refunded in full." action="Cancel order" onClose={() => setCancelling(null)} onSubmit={async (reason) => { await api.post(`/admin/orders/${f.kind}/${cancelling._id}/cancel`, { reason }); await state.reload(); }} />}</>;
}

export function AdminComplaints() {
  const { f, state, filter, pager } = useList('/admin/complaints', { status: 'open' });
  const { busy, run } = useAction();
  const [text, setText] = useState({});
  const update = (c, status) => run(c._id + status, async () => { await api.patch(`/admin/complaints/${c._id}`, { status, resolution: text[c._id] || undefined }); await state.reload(); }, 'Complaint updated');
  return <><PageTitle>Complaints</PageTitle><Tabs label="Status" value={f.status ?? ''} onChange={(s) => filter({ status: s || undefined })} options={[['open', 'Open'], ['in_review', 'In review'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed'], ['', 'All']]} />
    <div className="mt-5"><Loaded state={state} empty={<Empty title="No complaints here" />}>{(d) => <ul className="space-y-3">{d.items.map((c) => <li key={c._id} className="card p-4"><p className="flex flex-wrap justify-between gap-2"><b>{c.number}: {label(c.category)} on {c.targetNumber}</b><Status value={c.status} /></p><p className="mt-1">{c.description}</p><p className="mt-1 text-sm text-soft">{c.customer.name} ({c.customer.phone}) about <Link className="font-semibold text-brand" to={`/admin/suppliers/${c.supplier._id}`}>{c.supplier.businessName}</Link>, {dateTime(c.createdAt)}</p>{c.supplierResponse && <p className="mt-2 rounded-lg bg-mist p-3 text-[15px]"><b>Supplier:</b> {c.supplierResponse}</p>}{c.resolution && <p className="mt-2 text-[15px]"><b>Outcome:</b> {c.resolution}</p>}
      {['open', 'in_review'].includes(c.status) && <div className="mt-3 space-y-2 border-t border-line pt-3"><Field label="Outcome for the customer"><textarea rows={2} value={text[c._id] ?? ''} onChange={(e) => setText({ ...text, [c._id]: e.target.value })} /></Field><div className="flex flex-wrap gap-2">{c.status === 'open' && <Button small variant="secondary" busy={busy === `${c._id}in_review`} onClick={() => update(c, 'in_review')}>Start review</Button>}<Button small disabled={!text[c._id]?.trim()} busy={busy === `${c._id}resolved`} onClick={() => update(c, 'resolved')}>Resolve</Button><Button small variant="ghost" disabled={!text[c._id]?.trim()} busy={busy === `${c._id}dismissed`} onClick={() => update(c, 'dismissed')}>Dismiss</Button></div></div>}</li>)}</ul>}</Loaded>{pager}</div></>;
}

function CustomerDialog({ id, onClose }) {
  const state = useData(() => api.get(`/admin/customers/${id}`), [id]);
  const list = (title, rows) => <section className="mt-5"><h3 className="font-bold">{title}</h3>{rows.length ? <ul className="divide-y divide-line">{rows.map((o) => <li key={o._id} className="flex items-center justify-between gap-3 py-2 text-[15px]"><span>{o.number}, {dateOnly(o.createdAt)}</span><span className="flex items-center gap-2">{o.totalPaise != null && rupees(o.totalPaise)}<Status value={o.status} /></span></li>)}</ul> : <p className="text-soft">None</p>}</section>;
  return <Modal wide title="Customer history" onClose={onClose}><Loaded state={state}>{(c) => <><p><b>{c.name}</b>, {c.phone}, {c.email}</p><p className="text-sm text-soft">Joined {dateOnly(c.createdAt)}</p>{list('Water orders', c.orders)}{list('Tanker bookings', c.bookings)}{list('Complaints', c.complaints)}</>}</Loaded></Modal>;
}
export function AdminCustomers() {
  const { state, filter, pager } = useList('/admin/customers', {}, {});
  const { busy, run } = useAction();
  const [open, setOpen] = useState(null);
  return <><PageTitle action={<Search placeholder="Name, email or phone" onSearch={(q) => filter({ q })} />}>Customers</PageTitle><Loaded state={state} empty={<Empty title="No customers found" />}>{(d) => <Table head={['Name', 'Contact', 'Joined', 'Account', '']}>{d.items.map((c) => <tr key={c._id}><td><button type="button" className="font-semibold text-brand hover:underline" onClick={() => setOpen(c._id)}>{c.name}</button></td><td>{c.phone}<span className="block text-sm text-soft">{c.email}</span></td><td className="whitespace-nowrap">{dateOnly(c.createdAt)}</td><td><Badge tone={c.isActive ? 'green' : 'red'}>{c.isActive ? 'Active' : 'Deactivated'}</Badge></td><td><Button small variant="ghost" busy={busy === c._id} onClick={() => run(c._id, async () => { await api.patch(`/admin/customers/${c._id}`, { isActive: !c.isActive }); await state.reload(); }, c.isActive ? 'Account deactivated and signed out' : 'Account activated')}>{c.isActive ? 'Deactivate' : 'Activate'}</Button></td></tr>)}</Table>}</Loaded>{pager}{open && <CustomerDialog id={open} onClose={() => setOpen(null)} />}</>;
}

export function AdminPayments() {
  const { f, state, filter, pager } = useList('/admin/payments', {});
  const [refunding, setRefunding] = useState(null);
  return <><PageTitle>Payments</PageTitle><Tabs label="Status" value={f.status ?? ''} onChange={(s) => filter({ status: s || undefined })} options={[['', 'All'], ['paid', 'Paid'], ['refund_failed', 'Refund failed'], ['refunded', 'Refunded'], ['cod_collected', 'Cash collected'], ['created', 'Awaiting']]} />
    <div className="mt-5"><Loaded state={state} empty={<Empty title="No payments here" />}>{(d) => <Table head={['Order', 'Customer', 'Supplier', 'Amount', 'Status', '']}>{d.items.map((p) => <tr key={p._id}><td><b>{p.targetNumber}</b><span className="block text-sm text-soft">{dateTime(p.createdAt)}</span>{p.gatewayPaymentId && <span className="text-xs text-soft">{p.gatewayPaymentId}</span>}</td><td>{p.customer?.name}</td><td>{p.supplier?.businessName}</td><td className="tabular-nums">{rupees(p.amountPaise)}</td><td><span className="flex flex-col items-start gap-1"><Status value={p.status} /><TestBadge mode={p.mode} /></span>{p.refund?.error && <span className="mt-1 block text-sm text-red-700">{p.refund.error}</span>}{p.failures?.length > 0 && <span className="mt-1 block text-sm text-soft">Last failure: {p.failures.at(-1).reason}</span>}</td><td>{['paid', 'refund_failed'].includes(p.status) && <Button small variant="ghost" onClick={() => setRefunding(p)}>{p.status === 'paid' ? 'Refund' : 'Retry refund'}</Button>}</td></tr>)}</Table>}</Loaded>{pager}</div>
    {refunding && <ReasonDialog optional title={`Refund ${rupees(refunding.amountPaise)}?`} text={`The full amount for ${refunding.targetNumber} goes back to the customer.${refunding.mode === 'live' ? ' This is a live payment, so real money is returned.' : ''}`} action="Refund in full" onClose={() => setRefunding(null)} onSubmit={async (reason) => { const r = await api.post(`/admin/payments/${refunding._id}/refund`, { reason }); await state.reload(); if (r?.status === 'refund_failed') throw new Error(r.refund.error); }} />}</>;
}
export function AdminAudit() {
  const { state, pager } = useList('/admin/audit', {}, {});
  return <><PageTitle sub="Every decision an administrator has made.">Audit log</PageTitle><Loaded state={state} empty={<Empty title="No admin actions yet" />}>{(d) => <Table head={['When', 'Who', 'Action', 'Details']}>{d.items.map((a) => <tr key={a._id}><td className="whitespace-nowrap">{dateTime(a.createdAt)}</td><td>{a.actor?.name}</td><td>{a.action.replaceAll(/[._]/g, ' ')}</td><td className="text-sm text-soft">{Object.entries(a.details ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(', ')}</td></tr>)}</Table>}</Loaded>{pager}</>;
}
