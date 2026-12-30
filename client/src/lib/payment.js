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

/**
 * Opens Razorpay Checkout. Resolves to "paid" only after our own server has verified the payment, and
 * to "dismissed" if the customer closes it. The browser's word alone never marks anything as paid.
 */
export async function payWithRazorpay(checkout) {
  await loadCheckout();
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: checkout.keyId, order_id: checkout.gatewayOrderId, amount: checkout.amountPaise, currency: checkout.currency,
      name: 'Frigga Aqua', description: `${checkout.mode === 'test' ? 'TEST ' : ''}Order ${checkout.targetNumber}`, prefill: checkout.prefill, theme: { color: '#0369a1' },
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
