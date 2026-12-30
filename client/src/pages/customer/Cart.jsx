import { useState } from 'react';
import { AddressChoice, PaymentChoice, usePlace } from '../../components/Checkout.jsx';
import { BottlePhoto } from '../../components/art.jsx';
import { Stepper } from '../../components/ProductCard.jsx';
import { Button, Empty, Note, PageTitle, Spinner, useAction } from '../../components/ui.jsx';
import { useCart } from '../../context/index.jsx';
import { api } from '../../lib/api.js';
import { rupees } from '../../lib/format.js';

export default function Cart() {
  const { cart, setItem, reload } = useCart();
  const [addressId, setAddressId] = useState(null);
  const [payment, setPayment] = useState(null);
  const { busy: changing, run } = useAction();
  const { place, busy, errorNode } = usePlace(async (b) => { const r = await api.post('/customer/orders', b); reload(); return r; });
  if (!cart) return <Spinner />;
  if (!cart.items.length) return <div className="wrap py-10"><Empty title="Your cart is empty" action={<Button to="/water">Browse drinking water</Button>} /></div>;
  const problem = cart.items.some((i) => i.problem);
  return (
    <div className="wrap py-8">
      <PageTitle sub={`From ${cart.supplier?.businessName ?? 'a supplier who is no longer available'}`}>Cart and checkout</PageTitle>
      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-8">
          <ul className="card divide-y divide-line">{cart.items.map((i) => (
            <li key={i.product} className="flex items-center gap-4 p-4">
              <span className="size-14 shrink-0 rounded-lg bg-mist p-1">{i.imageUrl ? <img src={i.imageUrl} alt="" className="h-full w-full object-contain" /> : <BottlePhoto className="!object-contain" size={i.size} />}</span>
              <span className="min-w-0 flex-1"><b>{i.name ?? 'Unavailable item'}</b><span className="block text-sm text-soft">{i.size}{i.pricePaise ? `, ${rupees(i.pricePaise)} each` : ''}</span>{i.problem && <span className="block text-sm font-semibold text-red-700">{i.problem}</span>}</span>
              {i.name ? <Stepper name={i.name} value={i.quantity} min={i.minOrderQty} max={i.stock} busy={Boolean(changing)} onChange={(n) => run(i.product, () => setItem(i.product, n))} /> : <Button small variant="secondary" onClick={() => run(i.product, () => setItem(i.product, 0))}>Remove</Button>}
              <b className="w-20 text-right tabular-nums">{rupees(i.linePaise)}</b>
            </li>))}
          </ul>
          <AddressChoice value={addressId} onChange={setAddressId} />
          <PaymentChoice value={payment} onChange={setPayment} cod={cart.supplier?.codSupported} upiAtDoor={cart.supplier?.upiAtDoor} />
        </div>
        <aside className="card h-fit space-y-3 bg-mist p-5 lg:sticky lg:top-24">
          <h2 className="text-lg font-bold">Summary</h2>
          <dl className="space-y-1.5"><div className="flex justify-between"><dt>Items</dt><dd className="tabular-nums">{rupees(cart.itemsPaise)}</dd></div><div className="flex justify-between"><dt>Delivery</dt><dd className="tabular-nums">{cart.deliveryPaise ? rupees(cart.deliveryPaise) : 'Free'}</dd></div><div className="flex justify-between border-t border-line pt-2 text-lg font-bold"><dt>Total</dt><dd className="tabular-nums">{rupees(cart.totalPaise)}</dd></div></dl>
          {!addressId && <Note>Add a delivery address to continue.</Note>}
          {errorNode}
          <Button className="w-full" busy={busy} disabled={!addressId || !payment || problem} onClick={() => place({ addressId, choice: payment, expectedTotalPaise: cart.totalPaise }, reload)}>{payment && payment !== 'cod' ? 'Continue to payment' : 'Place order'}</Button>
          <p className="text-sm text-soft">You can cancel free of charge until the supplier starts preparing your order.</p>
        </aside>
      </div>
    </div>
  );
}
