import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useConfig, useDeliveryLocation, useToast } from '../context/index.jsx';
import { payWithRazorpay } from '../lib/payment.js';
import { AddressForm } from './AddressForm.jsx';
import { AddressText } from './order.jsx';
import { Button, FormError, Note } from './ui.jsx';

export function AddressChoice({ value, onChange }) {
  const { user } = useAuth();
  const { location } = useDeliveryLocation();
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (!value) onChange((user.addresses.find((a) => a.isDefault) ?? user.addresses[0])?._id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <fieldset><legend className="mb-3 text-lg font-bold">Deliver to</legend>
      <div className="space-y-2">{(user?.addresses ?? []).map((a) => <label key={a._id} className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 ${value === a._id ? 'border-brand bg-mist' : 'border-line'}`}><input type="radio" name="address" className="mt-1 size-4 accent-brand" checked={value === a._id} onChange={() => onChange(a._id)} /><span><b>{a.label}</b><span className="block text-sm text-soft"><AddressText a={a} /></span></span></label>)}</div>
      <Button variant="ghost" small className="mt-2" onClick={() => setAdding(true)}><Plus size={16} />Add an address</Button>
      {adding && <AddressForm start={location} onClose={() => setAdding(false)} onSaved={(_, id) => { onChange(id); setAdding(false); }} />}
    </fieldset>
  );
}

export function PaymentChoice({ value, onChange, cod }) {
  const { payments } = useConfig();
  const options = [
    payments.online && ['online', payments.mode === 'test' ? 'Pay online (test mode)' : 'Pay online', 'UPI, cards and net banking through Razorpay'],
    cod && ['cod', 'Cash on delivery', 'Pay the supplier when the water arrives'],
  ].filter(Boolean);
  useEffect(() => { if (!options.some(([k]) => k === value)) onChange(options[0]?.[0] ?? null); }, [cod]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!options.length) return <Note tone="amber">This supplier only takes online payment, which is not available right now.</Note>;
  return (
    <fieldset><legend className="mb-3 text-lg font-bold">Payment</legend><div className="space-y-2">{options.map(([k, name, text]) => <label key={k} className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 ${value === k ? 'border-brand bg-mist' : 'border-line'}`}><input type="radio" name="payment" className="mt-1 size-4 accent-brand" checked={value === k} onChange={() => onChange(k)} /><span><b>{name}</b><span className="block text-sm text-soft">{text}</span></span></label>)}</div></fieldset>
  );
}

/** Places an order or booking, opens payment if needed, then goes to the tracking page. */
export function usePlace(send) {
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // Same key while a request is unanswered, so pressing the button again cannot order twice.
  const key = useRef(crypto.randomUUID());
  const place = async (body, onError) => {
    setBusy(true); setError(null);
    let result;
    try {
      result = await send({ ...body, idempotencyKey: key.current });
    } catch (e) {
      if (e.status) key.current = crypto.randomUUID(); // the server answered "no", so the next try is a new one
      setError(e.message); setBusy(false); onError?.(e);
      return;
    }
    const url = `/orders/${result.kind}/${result.order._id}`;
    if (result.checkout) {
      try {
        if (await payWithRazorpay(result.checkout) === 'dismissed') toast('Payment not completed. You can still pay from this page.');
      } catch (e) { toast(e.message, 'error'); }
    }
    navigate(url, { replace: true });
  };
  return { place, busy, error, errorNode: <FormError>{error}</FormError> };
}
