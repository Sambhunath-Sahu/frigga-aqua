import { api } from './api.js';

let loading;
function loadCheckout() {
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => { loading = undefined; s.remove(); reject(new Error('Could not open the payment page. Check your connection and try again.')); };
    document.head.append(s);
  });
  return loading;
}

const INSTRUMENT = { upi: { method: 'upi' }, credit: { method: 'card', types: ['credit'] }, debit: { method: 'card', types: ['debit'] }, netbanking: { method: 'netbanking' }, wallet: { method: 'wallet' } };
const TITLE = { upi: 'Pay by UPI', credit: 'Pay by credit card', debit: 'Pay by debit card', netbanking: 'Pay by net banking', wallet: 'Pay by wallet' };
/** Puts the customer's choice first. The other methods stay below it, in case their account does not offer it. */
const display = (choice) => (INSTRUMENT[choice] ? { config: { display: { blocks: { chosen: { name: TITLE[choice], instruments: [INSTRUMENT[choice]] } }, sequence: ['block.chosen'], preferences: { show_default_blocks: true } } } } : {});

/**
 * Opens Razorpay Checkout. Resolves to "paid" only after our own server has verified the payment, and
 * to "dismissed" if the customer closes it. The browser's word alone never marks anything as paid.
 */
export async function payWithRazorpay(checkout, choice) {
  await loadCheckout();
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: checkout.keyId, order_id: checkout.gatewayOrderId, amount: checkout.amountPaise, currency: checkout.currency,
      name: 'Frigga Aqua', description: `${checkout.mode === 'test' ? 'TEST ' : ''}Order ${checkout.targetNumber}`, prefill: checkout.prefill, theme: { color: '#0369a1' }, ...display(choice),
      handler: (r) => api.post('/customer/payments/verify', {
        gatewayOrderId: r.razorpay_order_id, gatewayPaymentId: r.razorpay_payment_id, signature: r.razorpay_signature,
      }).then(() => resolve('paid'), reject),
      modal: { ondismiss: () => resolve('dismissed') },
    });
    rzp.on('payment.failed', ({ error }) => {
      api.post('/customer/payments/failed', { gatewayOrderId: checkout.gatewayOrderId, gatewayPaymentId: error?.metadata?.payment_id, reason: error?.description }).catch(() => {});
    });
    rzp.open();
  });
}
