const money = (digits) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: digits, maximumFractionDigits: digits });
const [whole, exact] = [money(0), money(2)];
export const rupees = (paise = 0) => (paise % 100 ? exact : whole).format(paise / 100);
/** "70.50" becomes 7050. Rounded, because 19.99 * 100 is not exactly 1999 in floating point. */
export const toPaise = (value) => Math.round(Number(value || 0) * 100);
export const fromPaise = (paise) => (paise == null ? '' : String(paise / 100));

const TZ = 'Asia/Kolkata';
export const dateTime = (d) => (d ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(d)) : '');
export const dateOnly = (d) => (d ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d)) : '');
export const timeOnly = (d) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(d));

const span = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);
export const eta = (e) => (e ? (e.maxMinutes < 60 ? `${e.minMinutes} to ${e.maxMinutes} min` : `${span(e.minMinutes)} to ${span(e.maxMinutes)}`) : '');
export const litres = (n) => `${Number(n).toLocaleString('en-IN')}\u00a0L`;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const LABELS = {
  PAYMENT_PENDING: 'Awaiting payment', PENDING: 'Waiting for supplier', ACCEPTED: 'Accepted', PREPARING: 'Preparing', DRIVER_ASSIGNED: 'Driver assigned',
  DISPATCHED: 'Dispatched', OUT_FOR_DELIVERY: 'Out for delivery', ARRIVED: 'Arrived', FILLING: 'Filling in progress', DELIVERED: 'Delivered',
  REJECTED: 'Declined', CANCELLED: 'Cancelled', EXPIRED: 'Payment not completed',
  domestic: 'Domestic, not for drinking', bathing_washing: 'Bathing and washing', cleaning: 'Cleaning', gardening: 'Gardening', toilet_flushing: 'Toilet flushing', construction: 'Construction', commercial: 'Commercial',
  borewell: 'Borewell', municipal_supply: 'Municipal supply', bwssb_supply: 'BWSSB supply', open_well: 'Open well', ro_plant: 'RO plant', treated_wastewater: 'Treated wastewater', other: 'Other',
  water_quality: 'Water quality', late_delivery: 'Late delivery', not_delivered: 'Not delivered', short_quantity: 'Short quantity', overcharged: 'Overcharged', behaviour: 'Behaviour', payment: 'Payment',
  open: 'Open', in_review: 'In review', resolved: 'Resolved', dismissed: 'Dismissed',
  pending: 'Pending review', approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended', verified: 'Verified', submitted: 'Submitted',
  created: 'Awaiting payment', paid: 'Paid', expired: 'Not paid', cod_due: 'Cash due on delivery', cod_collected: 'Cash collected', cod_cancelled: 'Cash not due',
  refund_pending: 'Refund in progress', refunded: 'Refunded', refund_failed: 'Refund failed',
  individual: 'Individual', partnership: 'Partnership', company: 'Company',
};
export const label = (key) => LABELS[key] ?? key;

export const FLOW = {
  order: ['PENDING', 'ACCEPTED', 'PREPARING', 'DRIVER_ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED'],
  booking: ['PENDING', 'ACCEPTED', 'DRIVER_ASSIGNED', 'DISPATCHED', 'OUT_FOR_DELIVERY', 'ARRIVED', 'FILLING', 'DELIVERED'],
};
export const isOpen = (status) => !['DELIVERED', 'REJECTED', 'CANCELLED', 'EXPIRED'].includes(status);
export const canCancel = (kind, status) => ['PAYMENT_PENDING', 'PENDING', 'ACCEPTED', ...(kind === 'booking' ? ['DRIVER_ASSIGNED'] : [])].includes(status);
