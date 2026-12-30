import { Banknote, CreditCard, Landmark, Plus, Smartphone, Wallet } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useConfig, useDeliveryLocation, useToast } from '../context/index.jsx';
import { rupees } from '../lib/format.js';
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

// Every online choice goes through the same Razorpay payment. The choice only decides which screen opens first.
const ONLINE = [
  ['upi', 'UPI', 'Google Pay, PhonePe, Paytm, BHIM or any UPI app', Smartphone],
  ['credit', 'Credit card', 'Visa, Mastercard, RuPay and more', CreditCard],
  ['debit', 'Debit card', 'Any Indian bank debit card', CreditCard],
  ['netbanking', 'Net banking', 'Pay from your bank account', Landmark],
  ['wallet', 'Wallet', 'Wallets supported by Razorpay', Wallet],
];
export const paymentMethod = (choice) => (choice === 'cod' ? 'cod' : 'online');

export function PaymentChoice({ value, onChange, cod, upiAtDoor }) {
  const { payments, demo } = useConfig();
  const door = cod && ['cod', upiAtDoor ? 'Cash on delivery, or UPI at your door' : 'Cash on delivery', upiAtDoor ? 'Pay the supplier in cash, or scan their UPI code, when the water arrives' : 'Pay the supplier when the water arrives', Banknote];
  const open = [...(payments.online ? ONLINE : []), ...(door ? [door] : [])];
  // Before a payment account is connected, the demo still shows what is coming, but nobody can choose it.
  const waiting = !payments.online && demo ? ONLINE : [];
  useEffect(() => { if (!open.some(([k]) => k === value)) onChange(open[0]?.[0] ?? null); }, [cod]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open.length) return <Note tone="amber">This supplier only takes online payment, which is not available right now.</Note>;
  const row = ([k, name, text, Icon], off) => (
    <label key={k} className={`flex items-center gap-3 rounded-xl border p-3.5 ${off ? 'cursor-not-allowed border-line bg-slate-50 opacity-70' : 'cursor-pointer'} ${value === k ? 'border-brand bg-mist' : 'border-line bg-white'}`}>
      <input type="radio" name="payment" className="size-4 shrink-0 accent-brand" disabled={off} checked={value === k} onChange={() => onChange(k)} /><Icon size={22} className="shrink-0 text-brand" /><span><b>{name}</b><span className="block text-sm text-soft">{text}</span></span>
    </label>);
  return (
    <fieldset><legend className="mb-3 text-lg font-bold">Payment</legend>
      {payments.online && payments.mode === 'test' && <Note tone="amber" className="mb-3">Test mode. No real money is charged.</Note>}
      <div className="grid gap-2 sm:grid-cols-2">{open.map((o) => row(o, false))}</div>
      {waiting.length > 0 && <><p className="mb-2 mt-4 text-sm font-medium text-soft">Available once the payment account is connected</p><div className="grid gap-2 sm:grid-cols-2">{waiting.map((o) => row(o, true))}</div></>}
      {payments.online && <p className="mt-2 text-sm text-soft">Online payments are handled by Razorpay. We never see your card number or UPI PIN.</p>}
    </fieldset>
  );
}

/** Pays the supplier's own UPI ID straight from the customer's app. The supplier confirms it, we do not. */
export function UpiAtDoor({ order: o, upiId, name }) {
  const link = `upi://pay?${new URLSearchParams({ pa: upiId, pn: name, am: (o.totalPaise / 100).toFixed(2), cu: 'INR', tn: o.number }).toString().replace(/\+/g, '%20').replace('%40', '@')}`; // some UPI apps do not decode the @
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(link); q.make(); return `data:image/svg+xml;utf8,${encodeURIComponent(q.createSvgTag({ cellSize: 4, margin: 8 }))}`; }, [link]);
  return (
    <section className="card p-5"><h2 className="font-bold">Pay {rupees(o.totalPaise)} by UPI</h2><p className="mt-1 text-[15px]">When the water arrives, pay <b>{name}</b> with Google Pay, PhonePe, Paytm or any UPI app. Or pay in cash.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4"><img src={svg} alt={`UPI code to pay ${name}`} className="size-40 rounded-xl border border-line bg-white" /><div className="min-w-0"><p className="text-sm text-soft">UPI ID</p><p className="font-semibold [overflow-wrap:anywhere]">{upiId}</p><a href={link} className="mt-3 inline-flex rounded-lg bg-brand px-4 py-2.5 font-semibold text-white hover:bg-deep lg:hidden">Open UPI app</a></div></div>
      <p className="mt-3 text-sm text-soft">This goes straight to the supplier. Check the name in your app before you pay, and pay only once you have your water.</p></section>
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
  const place = async ({ choice, ...body }, onError) => {
    setBusy(true); setError(null);
    let result;
    try {
      result = await send({ ...body, paymentMethod: paymentMethod(choice), idempotencyKey: key.current });
    } catch (e) {
      if (e.status) key.current = crypto.randomUUID(); // the server answered "no", so the next try is a new one
      setError(e.message); setBusy(false); onError?.(e);
      return;
    }
    const url = `/orders/${result.kind}/${result.order._id}`;
    if (result.checkout) {
      try {
        if (await payWithRazorpay(result.checkout, choice) === 'dismissed') toast('Payment not completed. You can still pay from this page.');
      } catch (e) { toast(e.message, 'error'); }
    }
    navigate(url, { replace: true });
  };
  return { place, busy, error, errorNode: <FormError>{error}</FormError> };
}
