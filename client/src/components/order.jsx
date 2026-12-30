import { Check } from 'lucide-react';
import { useConfig } from '../context/index.jsx';
import { FLOW, dateTime, label, litres } from '../lib/format.js';

/** Order progress as a filling tank, next to the time each step really happened. */
export function Tracker({ kind, status, history }) {
  const flow = FLOW[kind];
  const at = new Map(history.map((h) => [h.status, h]));
  const reached = flow.reduce((n, s, i) => (at.has(s) ? i : n), -1);
  const closed = !flow.includes(status) && status !== 'PAYMENT_PENDING';
  const steps = closed ? [...flow.filter((s) => at.has(s)), status] : flow;
  const fill = closed ? 0 : Math.round(((reached + 1) / flow.length) * 100);
  return (
    <div className="flex gap-5">
      {!closed && <div className="level w-14 shrink-0 rounded-2xl border-2 border-deep/20" aria-hidden="true"><i style={{ height: `${Math.min(fill, 94)}%` }} /></div>}
      <ol className="min-w-0 flex-1 space-y-3" aria-label="Order progress">
        {steps.map((s) => {
          const h = at.get(s);
          const current = s === status;
          return (
            <li key={s} aria-current={current ? 'step' : undefined} className={`flex items-start gap-3 ${h ? '' : 'text-soft'}`}>
              <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${h ? (closed && current ? 'bg-red-700' : 'bg-brand') : 'border-2 border-line'}`}>{h && <Check size={13} className="text-white" />}</span>
              <span className="min-w-0"><span className={current ? 'font-bold' : 'font-medium'}>{label(s)}</span>{h && <span className="block text-sm text-soft">{dateTime(h.at)}{h.note && s !== 'PENDING' ? ` · ${h.note}` : ''}</span>}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export const describe = (kind, o) => (kind === 'order'
  ? o.items.map((i) => `${i.quantity} × ${i.name} ${i.size === 'BULK' ? '' : i.size}`.trim()).join(', ')
  : `${litres(o.capacityLitres)} tanker, ${label(o.usage).toLowerCase()}`);

export const AddressText = ({ a }) => <>{[a.line1, a.line2, a.landmark && `Near ${a.landmark}`, a.locality, a.city, a.state, a.pincode].filter(Boolean).join(', ')}</>;

/** Demo people have made-up numbers that could belong to someone, so on a demo site those are never dialled. */
export function CallLink({ phone, className, children }) {
  const { demo } = useConfig();
  if (demo && /^\+919000\d/.test(phone)) return <span className="mt-2 inline-block text-sm text-soft">Calls are off for demo accounts</span>;
  return <a href={`tel:${phone}`} className={className}>{children}</a>;
}
