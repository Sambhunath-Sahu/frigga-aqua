import { AlertCircle, BadgeCheck, Droplets, Loader2, Star, TriangleAlert, X } from 'lucide-react';
import { cloneElement, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../context/index.jsx';
import { draft } from '../lib/draft.js';
import { label } from '../lib/format.js';

const VARIANTS = {
  primary: 'bg-brand text-white hover:bg-deep', secondary: 'border border-line bg-white text-ink hover:bg-mist',
  danger: 'bg-red-700 text-white hover:bg-red-800', ghost: 'text-brand hover:bg-mist',
};
const buttonClass = (variant, small) => `inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${small ? 'px-3 py-1.5 text-sm' : 'px-4 py-2.5'} ${VARIANTS[variant]}`;

export function Button({ variant = 'primary', small, busy, className = '', children, to, ...rest }) {
  const cls = `${buttonClass(variant, small)} ${className}`;
  if (to) return <Link to={to} className={cls} {...rest}>{children}</Link>;
  return <button type="button" className={cls} {...rest} disabled={busy || rest.disabled}>{busy && <Loader2 size={16} className="animate-spin" />}{children}</button>;
}

export function Field({ label: text, hint, error, children, className = '' }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{text}</label>
      {cloneElement(children, { id, className: `input ${children.props.className ?? ''}`, 'aria-invalid': error ? true : undefined, 'aria-describedby': hint || error ? `${id}-h` : undefined })}
      {(error || hint) && <p id={`${id}-h`} className={`mt-1 text-sm ${error ? 'text-red-700' : 'text-soft'}`}>{error || hint}</p>}
    </div>
  );
}
export const Check = ({ children, ...rest }) => (
  <label className="flex items-start gap-2.5 text-[15px]"><input type="checkbox" className="mt-1 size-4 shrink-0 accent-brand" {...rest} /><span>{children}</span></label>
);

const TONES = { green: 'bg-emerald-50 text-emerald-800', amber: 'bg-amber-50 text-amber-900', red: 'bg-red-50 text-red-800', blue: 'bg-sky-100 text-deep', grey: 'bg-slate-100 text-slate-700' };
const STATUS_TONE = {
  DELIVERED: 'green', approved: 'green', verified: 'green', paid: 'green', cod_collected: 'green', refunded: 'green', resolved: 'green',
  REJECTED: 'red', CANCELLED: 'red', rejected: 'red', suspended: 'red', refund_failed: 'red',
  PENDING: 'amber', PAYMENT_PENDING: 'amber', pending: 'amber', submitted: 'amber', open: 'amber', refund_pending: 'amber', cod_due: 'amber', created: 'amber',
  EXPIRED: 'grey', expired: 'grey', dismissed: 'grey', cod_cancelled: 'grey',
};
export const Badge = ({ tone = 'grey', children }) => <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[13px] font-semibold ${TONES[tone]}`}>{children}</span>;
export const Status = ({ value }) => <Badge tone={STATUS_TONE[value] ?? 'blue'}>{label(value)}</Badge>;
export const TestBadge = ({ mode }) => (mode === 'test' ? <Badge tone="amber">Test payment</Badge> : null);
export const DemoBadge = ({ show }) => (show ? <Badge tone="grey">Demo data</Badge> : null);
export const Verified = () => <Badge tone="green"><BadgeCheck size={14} />Verified</Badge>;

/** The one place that decides how water quality is worded, so potable and non-potable never blur. */
export const WaterClass = ({ potable }) => (potable
  ? <Badge tone="green"><Droplets size={14} />Potable, report verified</Badge>
  : <Badge tone="amber"><TriangleAlert size={14} />Non-potable, not for drinking</Badge>);

export const Rating = ({ avg, count }) => (count
  ? <span className="inline-flex items-center gap-1 text-sm font-semibold"><Star size={15} className="fill-amber-400 text-amber-400" />{Number(avg).toFixed(1)}<span className="font-normal text-soft">({count})</span></span>
  : <span className="text-sm text-soft">No ratings yet</span>);

/** Read-only stars for a whole-number score. */
export const Stars = ({ value, size = 16 }) => <span role="img" aria-label={`${value} out of 5`} className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} className={n <= value ? 'fill-amber-400 text-amber-400' : 'fill-slate-200 text-slate-200'} />)}</span>;

/** The average, and how many customers gave each score. */
export const RatingSummary = ({ avg, count, breakdown }) => (
  <div className="card grid items-center gap-5 p-5 sm:grid-cols-[auto_1fr]">
    <div className="text-center"><p className="text-5xl font-extrabold tabular-nums">{Number(avg).toFixed(1)}</p><Stars value={Math.round(avg)} size={18} /><p className="mt-1 text-sm text-soft">{count} rating{count === 1 ? '' : 's'}</p></div>
    <ul className="space-y-1.5">{breakdown.map((b) => <li key={b.rating} className="flex items-center gap-2 text-sm"><span className="flex w-8 items-center gap-1 tabular-nums">{b.rating}<Star size={13} className="fill-amber-400 text-amber-400" /></span><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100"><i className="block h-full rounded-full bg-amber-400" style={{ width: `${count ? (b.count / count) * 100 : 0}%` }} /></span><span className="w-7 text-right tabular-nums text-soft">{b.count}</span></li>)}</ul>
  </div>
);

export const Spinner = ({ text = 'Loading' }) => <p className="flex items-center justify-center gap-2 py-16 text-soft"><Loader2 className="animate-spin" size={20} />{text}</p>;
export const Note = ({ tone = 'blue', children, className = '' }) => <div className={`flex gap-2.5 rounded-xl px-4 py-3 text-[15px] ${TONES[tone]} ${className}`}><AlertCircle size={18} className="mt-0.5 shrink-0" /><div className="min-w-0">{children}</div></div>;
export const Empty = ({ title, children, action }) => <div className="rounded-2xl border border-dashed border-line px-6 py-12 text-center"><p className="text-lg font-semibold">{title}</p>{children && <p className="mx-auto mt-1 max-w-md text-soft">{children}</p>}{action && <div className="mt-5">{action}</div>}</div>;

/** Handles the loading, error and empty states around a list or record. */
export function Loaded({ state, empty, children }) {
  if (state.error) return <Note tone="red">{state.error.message} <button type="button" className="font-semibold underline" onClick={() => state.reload({ quiet: false })}>Try again</button></Note>;
  if (state.loading && !state.data) return <Spinner />;
  if (!state.data) return null;
  const items = state.data.items ?? (Array.isArray(state.data) ? state.data : null);
  if (items && !items.length && empty) return empty;
  return children(state.data);
}

export function Modal({ title, onClose, children, wide }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} className={`max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl p-0 text-ink ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-white px-5 py-3.5">
        <h2 className="text-lg font-bold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-mist"><X size={20} /></button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

/** Runs an action with a busy flag, and shows any failure instead of swallowing it. */
export function useAction() {
  const [busy, setBusy] = useState(null);
  const toast = useToast();
  const run = async (key, fn, success) => {
    setBusy(key);
    try {
      const result = await fn();
      if (success) toast(success, 'success');
      return result ?? true;
    } catch (e) {
      toast(e.message, 'error');
      return null;
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

/** Form helper: values, field errors reported by the server, and submit. "draft" keeps what was typed through a refresh. */
export function useForm(initial, onSubmit, { draft: name } = {}) {
  const [values, setValues] = useState(() => (name ? { ...initial, ...draft.load(name) } : initial));
  const touched = useRef(false);
  useEffect(() => { if (name && touched.current) draft.save(name, values); touched.current = true; }, [name, values]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const bind = (name) => ({ name, value: values[name] ?? '', onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.value })) });
  const bindCheck = (name) => ({ name, checked: Boolean(values[name]), onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.checked })) });
  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await onSubmit(values);
      if (name) draft.clear(name);
    } catch (err) {
      const fields = Object.fromEntries((Array.isArray(err.details) ? err.details : []).filter((d) => d.field).map((d) => [d.field, d.message]));
      setErrors({ ...fields, form: err.message });
    } finally {
      setBusy(false);
    }
  };
  return { values, setValues, errors, busy, bind, bindCheck, submit };
}
export const FormError = ({ children }) => (children ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-[15px] font-medium text-red-800">{children}</p> : null);

export const Tabs = ({ value, onChange, options, label: text }) => (
  <div role="tablist" aria-label={text} className="flex gap-1 overflow-x-auto rounded-xl bg-mist p-1">
    {options.map(([key, name]) => (
      <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)} className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold ${value === key ? 'bg-white text-deep shadow-sm' : 'text-soft hover:text-ink'}`}>{name}</button>
    ))}
  </div>
);
export const Pager = ({ meta, onPage }) => (meta?.pages > 1 ? (
  <nav aria-label="Pages" className="mt-5 flex items-center justify-center gap-3 text-sm">
    <Button small variant="secondary" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>Previous</Button>
    <span>Page {meta.page} of {meta.pages}</span>
    <Button small variant="secondary" disabled={meta.page >= meta.pages} onClick={() => onPage(meta.page + 1)}>Next</Button>
  </nav>) : null);

export const PageTitle = ({ children, sub, action }) => <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-bold sm:text-3xl">{children}</h1>{sub && <p className="mt-1 text-soft">{sub}</p>}</div>{action}</div>;
export const Stat = ({ name, value, note, to }) => {
  const body = <><p className="text-sm text-soft">{name}</p><p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>{note && <p className="mt-0.5 text-sm text-soft">{note}</p>}</>;
  return to ? <Link to={to} className="card block p-4 hover:border-brand">{body}</Link> : <div className="card p-4">{body}</div>;
};

/** Stacked daily bars: water orders below, tanker bookings above. */
export function TrendChart({ rows, title }) {
  const max = Math.max(1, ...rows.map((r) => r.orders + r.bookings));
  const name = (p) => (p.length > 7 ? String(Number(p.slice(8))) : new Date(`${p}-15`).toLocaleString('en-IN', { month: 'short' }));
  return (
    <figure className="card p-4">
      <figcaption className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{title}</span>
        <span className="flex gap-4 text-sm text-soft"><span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-brand" />Water orders</span><span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-sky-300" />Tanker bookings</span></span>
      </figcaption>
      <div className="mt-4 flex h-40 items-end gap-1.5">
        {rows.map((r) => (
          <div key={r.period} title={`${r.period}: ${r.orders} orders, ${r.bookings} bookings`} className="flex h-full flex-1 flex-col justify-end text-center">
            <span className="text-xs tabular-nums text-soft">{r.orders + r.bookings || ''}</span>
            <span className="rounded-t bg-sky-300" style={{ height: `${(r.bookings / max) * 78}%` }} />
            <span className={`bg-brand ${r.bookings ? '' : 'rounded-t'}`} style={{ height: `${(r.orders / max) * 78}%` }} />
            <span className="mt-1 border-t border-line pt-1 text-xs text-soft">{name(r.period)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}
