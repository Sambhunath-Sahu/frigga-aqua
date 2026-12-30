import { env } from '../config/env.js';
import { ACTIVE_STATUSES, ORDER_STATUS as S, PAYMENT_WINDOW_MINUTES, TANKER_CAPACITIES, TIMEZONE, TRANSITIONS } from '../constants.js';
import { Complaint, Order, Payment, Supplier, TankerBooking } from '../models/index.js';
import { inOperatingArea } from '../utils/geo.js';
import { adminOverview, supplierOverview } from './analytics.service.js';
import { findNearbySuppliers, searchProducts, searchTankers } from './discovery.service.js';
import { liveTracking } from './tracking.service.js';

/*
 * The chat assistant. It works out what is being asked, then answers from the database, limited to what the
 * signed-in person may see. It is rule-based on purpose: every number it gives was read, not generated, so
 * it cannot invent an arrival time or a price. It never changes anything; it links to the page that does.
 */

const rupees = (p) => `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const mins = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);
const range = (e) => (e.maxMinutes < 60 ? `${e.minMinutes} to ${mins(e.maxMinutes)}` : `${mins(e.minMinutes)} to ${mins(e.maxMinutes)}`);
const clock = (d) => new Intl.DateTimeFormat('en-IN', { timeZone: TIMEZONE, hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }).format(d);
const litres = (n) => `${n.toLocaleString('en-IN')} litre`;
const ago = (d) => { const s = Math.round((Date.now() - d) / 1000); return s < 60 ? 'just now' : `${mins(Math.round(s / 60))} ago`; };

const STATUS_TEXT = {
  PAYMENT_PENDING: 'waiting for your payment', PENDING: 'waiting for the supplier to accept it', ACCEPTED: 'accepted by the supplier', PREPARING: 'being prepared',
  DRIVER_ASSIGNED: 'assigned to a driver and about to leave', DISPATCHED: 'dispatched', OUT_FOR_DELIVERY: 'out for delivery', ARRIVED: 'at your location', FILLING: 'filling your tank now',
  DELIVERED: 'delivered', REJECTED: 'declined by the supplier', CANCELLED: 'cancelled', EXPIRED: 'closed because payment was not completed',
};
const PAYMENT_TEXT = {
  created: 'not paid yet', paid: 'paid', expired: 'not paid, and nothing was charged', cod_due: 'cash, payable on delivery', cod_collected: 'paid in cash', cod_cancelled: 'cancelled, nothing is due',
  refund_pending: 'being refunded', refunded: 'refunded to your original payment method', refund_failed: 'waiting for our team, because the refund did not go through the first time',
};
const DEFAULT_SUGGESTIONS = ['Where is my order?', 'Price of 20L can', '5000 litre tanker price', 'Can I drink tanker water?'];
const say = (reply, links = [], suggestions = []) => ({ reply, links, suggestions });
const signIn = () => say('Please sign in first, so that I can look up your own orders.', [{ label: 'Sign in', to: '/login' }], ['Price of 20L can', 'How do I book a tanker?']);
const orderLink = (kind, o, label = 'Open order') => ({ label, to: `/orders/${kind}/${o._id}` });

/* ---------- Finding the order being talked about ---------- */

const name = (kind, o) => (kind === 'order' ? `Order ${o.number}` : `Tanker booking ${o.number}`);
const contents = (kind, o) => (kind === 'order' ? o.items.map((i) => `${i.quantity} × ${i.name}${i.size === 'BULK' ? '' : ` ${i.size}`}`).join(', ') : `${litres(o.capacityLitres)} tanker`);

async function relevantOrders(user, message) {
  const number = message.match(/FA[WT]-?[2-9A-HJ-NP-Z]{8}/i)?.[0].toUpperCase().replace(/^(FA[WT])-?/, '$1-');
  const find = async (filter, limit) => {
    const [a, b] = await Promise.all([[Order, 'order'], [TankerBooking, 'booking']].map(async ([Model, kind]) =>
      (await Model.find({ customer: user._id, ...filter }).sort({ createdAt: -1 }).limit(limit).populate('supplier', 'businessName phone')).map((doc) => ({ kind, doc }))));
    return [...a, ...b].sort((x, y) => y.doc.createdAt - x.doc.createdAt);
  };
  if (number) return { list: await find({ number }, 1), number };
  const active = await find({ status: { $in: [S.PAYMENT_PENDING, ...ACTIVE_STATUSES] } }, 5);
  return active.length ? { list: active, active: true } : { list: (await find({}, 1)).slice(0, 1) };
}

/** Wraps an answer about "my order": sign-in, nothing found, one order or several. */
async function aboutOrders(user, message, one) {
  if (!user) return signIn();
  if (user.role !== 'customer') return staffSummary(user);
  const { list, number } = await relevantOrders(user, message);
  if (!list.length) {
    return number ? say(`I cannot find ${number} in your account. Please check the number.`, [{ label: 'My orders', to: '/orders' }])
      : say('You have no orders yet.', [{ label: 'Order water', to: '/water' }, { label: 'Book a tanker', to: '/tankers' }]);
  }
  const parts = await Promise.all(list.map(({ kind, doc }) => one(kind, doc)));
  return say(parts.join('\n\n'), list.slice(0, 3).map(({ kind, doc }) => orderLink(kind, doc, list.length > 1 ? doc.number : 'Open live tracking')), ['How long will it take?', 'Who is the driver?', 'Can I cancel it?']);
}

/** Time left, from the driver's position when there is one, otherwise from the estimate made at ordering. */
function timeLeft(kind, o) {
  const live = liveTracking(kind, o);
  if (o.status === S.ARRIVED || o.status === S.FILLING) return 'It has already reached you.';
  if (live?.eta && !live.stale) return `From the driver's current position it should take about ${range(live.eta)}.`;
  if (o.deliveryType === 'scheduled') return `It is scheduled for ${clock(o.startsAt)}.`;
  if (!o.eta || !ACTIVE_STATUSES.includes(o.status)) return '';
  const passed = Math.round((Date.now() - o.createdAt) / 60_000);
  const left = { minMinutes: Math.max(5, o.eta.minMinutes - passed), maxMinutes: o.eta.maxMinutes - passed };
  if (left.maxMinutes <= 5) return `It was estimated at ${range(o.eta)} and is now running late. Calling the supplier is the quickest way to check.`;
  return `The estimate is about ${range(left)} from now. It depends on traffic and the supplier's other orders.`;
}

function whereIs(kind, o) {
  const live = liveTracking(kind, o);
  if (live && !live.stale) return live.distanceKm < 0.2 ? 'The driver is very close to your address.' : `The driver is ${live.distanceKm} km from your address (updated ${ago(live.at)}).`;
  if (live) return `The driver was last seen ${live.distanceKm} km from your address, ${ago(live.at)}. Their phone has not sent an update since.`;
  if ([S.DISPATCHED, S.OUT_FOR_DELIVERY].includes(o.status)) return 'It is on the way, but the driver is not sharing a live location, so I cannot tell you exactly where it is.';
  return '';
}
const join = (...parts) => parts.filter(Boolean).join(' ');

const track = (user, m) => aboutOrders(user, m, (kind, o) => join(`${name(kind, o)} (${contents(kind, o)}) is ${STATUS_TEXT[o.status]}.`, whereIs(kind, o), timeLeft(kind, o),
  o.closeReason && !ACTIVE_STATUSES.includes(o.status) && o.status !== S.DELIVERED ? `Reason: ${o.closeReason}.` : '', o.deliveredAt ? `Delivered on ${clock(o.deliveredAt)}.` : ''));

const driver = (user, m) => aboutOrders(user, m, (kind, o) => {
  if (o.driver?.name && ACTIVE_STATUSES.includes(o.status)) return join(`${o.driver.name} is delivering ${name(kind, o).toLowerCase()}. Phone: ${o.driver.phone}.`, o.registrationNumber ? `Vehicle ${o.registrationNumber}.` : '', whereIs(kind, o));
  return ACTIVE_STATUSES.includes(o.status) ? `No driver has been assigned to ${name(kind, o)} yet. It is ${STATUS_TEXT[o.status]}.` : `${name(kind, o)} is ${STATUS_TEXT[o.status]}, so no driver is on the way.`;
});

const payment = (user, m) => (user?.role === 'customer' ? aboutOrders(user, m, async (kind, o) => {
  const p = await Payment.findById(o.payment).lean();
  return join(`${name(kind, o)}: ${rupees(o.totalPaise)}, ${PAYMENT_TEXT[p.status]}.`, p.mode === 'test' ? 'This was a test payment, so no real money moved.' : '', p.status === 'refunded' ? 'Banks can take a few working days to show it.' : '');
}) : refundPolicy());

const details = (user, m) => aboutOrders(user, m, (kind, o) => join(`${name(kind, o)}: ${contents(kind, o)} from ${o.supplier.businessName}. Total ${rupees(o.totalPaise)}. Placed ${clock(o.createdAt)}, going to ${o.address.line1}, ${o.address.locality}.`, `It is ${STATUS_TEXT[o.status]}.`));

const cancel = async (user, m) => {
  const rule = 'You can cancel drinking water until the supplier starts preparing it, and a tanker until it is dispatched. There is no charge.';
  if (user?.role !== 'customer') return say(rule, [{ label: 'Refund policy', to: '/refunds' }]);
  const res = await aboutOrders(user, m, (kind, o) => {
    if (!ACTIVE_STATUSES.includes(o.status) && o.status !== S.PAYMENT_PENDING) return `${name(kind, o)} is already ${STATUS_TEXT[o.status]}.`;
    return TRANSITIONS[kind][o.status]?.CANCELLED?.includes('customer') ? `Yes, ${name(kind, o)} can still be cancelled. Open it and choose Cancel. Any online payment is refunded in full.`
      : `${name(kind, o)} is ${STATUS_TEXT[o.status]}, so it is too late to cancel it yourself. Call the supplier, or raise a complaint from the order page.`;
  });
  return { ...res, reply: `${res.reply}\n\n${rule}` };
};

async function history(user) {
  if (!user) return signIn();
  if (user.role !== 'customer') return staffSummary(user);
  const count = (Model, f = {}) => Model.countDocuments({ customer: user._id, ...f });
  const [w, t, dw, dt, c] = await Promise.all([count(Order), count(TankerBooking), count(Order, { status: S.DELIVERED }), count(TankerBooking, { status: S.DELIVERED }), Complaint.countDocuments({ customer: user._id, status: { $in: ['open', 'in_review'] } })]);
  return say(`You have placed ${w} water order${w === 1 ? '' : 's'} (${dw} delivered) and ${t} tanker booking${t === 1 ? '' : 's'} (${dt} delivered).${c ? ` You have ${c} open complaint${c === 1 ? '' : 's'}.` : ''}`, [{ label: 'My orders', to: '/orders' }]);
}

/* ---------- Shopping ---------- */

const needPlace = (what) => say(`Set your delivery location at the top of the page and ask me again. ${what} depend on where you are.`, [], ['How do I book a tanker?', 'How can I pay?']);

function sizeIn(m) {
  const n = m.match(/(\d+(?:\.\d+)?)\s*(ml|l\b|lt|ltr|litre|liter)/i);
  if (!n) return /bulk/i.test(m) ? 'BULK' : undefined;
  return /ml/i.test(n[2]) ? { 500: '500ml' }[n[1]] : { 20: '20L', 10: '10L', 5: '5L', 2: '2L', 1: '1L', 0.5: '500ml' }[Number(n[1])];
}
async function products(user, m, at) {
  if (!at) return needPlace('Prices and stock');
  const size = sizeIn(m);
  const { items, meta } = await searchProducts({ ...at, size, sort: 'price', page: 1, limit: 4 });
  const what = size ? (size === 'BULK' ? 'bulk packs' : `${size} water`) : 'drinking water';
  if (!items.length) return say(`No supplier near you has ${what} in stock right now.`, [{ label: 'See all water', to: '/water' }]);
  return say(`${meta.total} option${meta.total === 1 ? '' : 's'} for ${what} near you, lowest price first:\n${items.map((p) => `• ${p.name}${p.size === 'BULK' ? '' : ` ${p.size}`}, ${rupees(p.pricePaise)} from ${p.supplier.businessName}. ${p.stock} in stock, about ${range(p.eta)}.`).join('\n')}`, [{ label: 'Order water', to: size ? `/water?size=${size}` : '/water' }]);
}

function capacityIn(m) {
  const n = m.replace(/(\d),(?=\d{3})/g, '$1').match(/(\d+(?:\.\d+)?)\s*(k\b|kl\b)?/i);
  if (!n) return undefined;
  const value = Number(n[1]) * (n[2] ? 1000 : 1);
  return value >= 500 ? value : undefined;
}
async function tankers(user, m, at) {
  const capacity = capacityIn(m);
  if (capacity && !TANKER_CAPACITIES.includes(capacity)) return say(`We do not have a ${litres(capacity)} tanker. The sizes are ${TANKER_CAPACITIES.map((c) => c.toLocaleString('en-IN')).join(', ')} litres.`, [{ label: 'Book a tanker', to: '/tankers' }]);
  if (!at) return needPlace('Tanker prices and availability');
  const list = await searchTankers({ ...at, capacity });
  if (!list.length) return say(`No ${capacity ? `${litres(capacity)} ` : ''}tanker is free near you right now. You can schedule one for later.`, [{ label: 'Choose a time', to: '/tankers' }]);
  return say(`${list.length} tanker${list.length === 1 ? ' is' : 's are'} free now, lowest price first:\n${list.slice(0, 4).map((t) => `• ${litres(t.capacityLitres)}, ${rupees(t.price.totalPaise)} from ${t.supplier.businessName}, about ${range(t.eta)}. ${t.classification === 'potable_verified' ? 'Potable, report verified.' : 'Not for drinking.'}`).join('\n')}`, [{ label: 'Book a tanker', to: '/tankers' }]);
}
async function suppliers(user, m, at) {
  if (!at) return needPlace('Suppliers');
  const list = await findNearbySuppliers(at);
  if (!list.length) return say('No approved supplier covers your location yet.');
  return say(`${list.length} supplier${list.length === 1 ? '' : 's'} deliver${list.length === 1 ? 's' : ''} to you, nearest first:\n${list.slice(0, 5).map((s) => `• ${s.businessName}, ${s.km.toFixed(1)} km away${s.ratingCount ? `, rated ${s.ratingAvg.toFixed(1)}` : ''}. ${[s.services.drinkingWater && 'Drinking water', s.services.tankerWater && 'tankers'].filter(Boolean).join(' and ')}.`).join('\n')}`, [{ label: 'See them on the map', to: '/suppliers' }]);
}

/* ---------- Facts about the app ---------- */

function refundPolicy() { return say('If a supplier declines or an order is cancelled, any online payment is refunded in full to the original payment method. For cash orders nothing is charged unless the water is delivered.', [{ label: 'Refund policy', to: '/refunds' }]); }
const payMethods = () => say(env.paymentsConfigured
  ? `You can pay online by UPI (Google Pay, PhonePe, Paytm and others), credit card, debit card, net banking or wallet through Razorpay, or in cash on delivery where the supplier accepts it. Online orders are held for ${PAYMENT_WINDOW_MINUTES} minutes while you pay.${env.paymentMode === 'test' ? ' Payments are in test mode, so no real money is charged.' : ''}`
  : 'Pay on delivery, in cash or by scanning the supplier\'s UPI code where they offer one. Online payment by card or UPI is not switched on yet.');
const safety = () => say('Please do not drink tanker water. Tankers are for washing, cleaning, gardening, construction and similar uses. A tanker shows "Potable, report verified" only while a water quality report our team has checked is in date. For drinking, order sealed cans or bottles.', [{ label: 'Drinking water', to: '/water' }]);
const howTanker = () => say(`Open Water tankers, pick a size from ${TANKER_CAPACITIES[0].toLocaleString('en-IN')} to ${TANKER_CAPACITIES.at(-1).toLocaleString('en-IN')} litres, choose the use, and take it now or schedule it up to 14 days ahead. You see the full price before you confirm.`, [{ label: 'Book a tanker', to: '/tankers' }]);
const howOrder = () => say('Set your location, open Drinking water, add cans or bottles to your cart, then choose an address and payment. Each order comes from one supplier.', [{ label: 'Order water', to: '/water' }]);
const complaint = () => say('Open the order and choose Raise a complaint. Our team and the supplier both see it, and you are told the outcome.', [{ label: 'My orders', to: '/orders' }]);
const become = () => say('Register your business, upload your documents, and add products or tankers. Customers see you once our team has verified the documents.', [{ label: 'Become a supplier', to: '/become-a-supplier' }]);
const verified = () => say('Every supplier is checked before customers can see them: identity, business registration, and an FSSAI licence for drinking water. Each tanker also needs its vehicle and civic registration. If a required document expires, the supplier is hidden automatically.', [{ label: 'Suppliers near me', to: '/suppliers' }]);
const account = () => say('You can change your name, mobile number, addresses and password on your profile page. If you forgot your password, use the reset link on the sign-in page.', [{ label: 'Profile', to: '/profile' }, { label: 'Forgot password', to: '/forgot-password' }]);
const area = () => say('We work across India, in all 28 states and 8 union territories. Set your exact location and you will see only the suppliers whose delivery area really reaches you.', [{ label: 'Suppliers near me', to: '/suppliers' }]);
const contact = () => { const c = [env.SUPPORT_EMAIL, env.SUPPORT_PHONE].filter(Boolean); return say(c.length ? `You can reach us at ${c.join(' or ')}.` : 'Our contact details are not published yet. For a problem with an order, raise a complaint from the order page and our team will see it.', [{ label: 'Contact', to: '/contact' }]); };
const about = () => say('Frigga Aqua connects people across India with verified water suppliers. You can order sealed drinking water, book water tankers, and follow each delivery live.', [{ label: 'Drinking water', to: '/water' }, { label: 'Water tankers', to: '/tankers' }]);
const hello = (user) => say(`Hello${user ? ` ${user.name.split(' ')[0]}` : ''}! Ask me where your order is, how long it will take, or about prices, tankers and refunds.`, [], DEFAULT_SUGGESTIONS);
const thanks = () => say('Happy to help.', [], DEFAULT_SUGGESTIONS);

async function staffSummary(user) {
  if (user.role === 'admin') { const o = await adminOverview(); return say(`${o.total.active} active deliveries, ${o.total.today} orders today. Waiting for you: ${o.attention.pendingSuppliers} suppliers, ${o.attention.pendingTankers} tankers and ${o.attention.openComplaints} complaints.`, [{ label: 'Admin overview', to: '/admin' }]); }
  const o = await supplierOverview(await Supplier.findOne({ owner: user._id }));
  return say(`You have ${o.total.pending} new orders to answer, ${o.total.active - o.total.pending} in progress and ${o.total.today} received today. Earnings this month: ${rupees(o.monthEarningsPaise)}.`, [{ label: 'Orders', to: '/supplier/orders' }]);
}

/* ---------- Working out the question ---------- */

const ORDER = '(order|booking|delivery|parcel|water|tanker|can|it|driver|vehicle|pani|paani)';
// First match wins, so narrow questions come before broad ones. Common Hinglish words are included.
const INTENTS = [
  [/\bFA[WT]-?[2-9A-HJ-NP-Z]{8}\b/i, (u, m) => (/pay|paid|refund/i.test(m) ? payment(u, m) : /cancel/i.test(m) ? cancel(u, m) : /driver/i.test(m) ? driver(u, m) : track(u, m))],
  [/(drink|safe|potable|cook|purity|quality).*(tanker|borewell)|(tanker|borewell).*(drink|safe|potable|cook|purity|quality)|\bnon.?potable\b|\bpotable\b/i, safety],
  [/(become|register|join|sign ?up).*(supplier|seller|vendor|partner)|(sell|supply) (my )?water|partner with/i, become],
  [/complain|dirty|bad (smell|water|taste)|leak|damaged|rude|less water|half (filled|empty)|problem with|issue with|not (received|delivered)|wrong (item|order)/i, complaint],
  [/cancel/i, cancel],
  [/(refund|money back).*(policy|how|rule|work)|(how|policy).*(refund|money back)/i, refundPolicy],
  [/refund|money back|payment status|(did|have) i pa(y|id)|is (it|my order) paid|paisa/i, payment],
  [/(how|which|what).*(pay|payment)|payment (method|option|mode)|\bcod\b|cash on delivery|\bupi\b|card accepted/i, payMethods],
  [/driver|who('s| is) (bringing|delivering|coming)|vehicle number/i, driver],
  [new RegExp(`where('s| is| are)?.*\\b${ORDER}\\b|track|live location|current location|kahan|kaha\\b|kidhar|(status|update).*${ORDER}|${ORDER}.*(status|reached|arriv|coming|late|delay|now)|my (order|booking|delivery)('s)? status`, 'i'), track],
  [/how (long|much time)|what time|when (will|is|does)|\beta\b|arriv|reach me|kab (tak|aayega|ayega)|kitna (time|der)|time left|late\b|delay/i, track],
  [/what (did|have) i order|order details|details of my|my last order|total (of|for) my|summary/i, details],
  [/my orders|order history|how many orders|past orders|previous orders/i, history],
  [/how.*(book|order|get|hire).*tanker|tanker.*how/i, howTanker],
  [/tanker|truck|lorry|construction|\d{4,5}\s*(l|lt|ltr|litre|liter)|\d+\s*kl\b/i, tankers],
  [/how.*(order|buy|place)/i, howOrder],
  [/verified|genuine|trust|fssai|licen[cs]e|document/i, verified],
  [/supplier|vendor|seller|who deliver|near(by| me)|shops?/i, suppliers],
  [/price|cost|rate|cheap|how much|kitn[ae]|stock|available|bottle|\bcans?\b|\bjar\b|\bbulk\b|\d+\s*(ml|l|lt|ltr|litre|liter)\b|drinking water|buy water|need water/i, products],
  [/password|account|profile|address|phone number|email|log ?in|sign ?in|logout/i, account],
  [/contact|support|customer care|call you|helpline|human|agent/i, contact],
  [/area|location|city|state|serve|india|bengaluru|bangalore|deliver to/i, area],
  [/what (is|does).*(frigga|app|this)|about (the )?(app|frigga|you)|who are you|features|what can (you|i)|^help/i, about],
  [/^(hi+|hello|hey|hii+|namaste|good (morning|evening|afternoon))\b/i, hello],
  [/thank|thanks|great|^ok(ay)?\b|dhanyavad|shukriya/i, thanks],
];

export async function answer(user, { message, lat, lng }) {
  const at = lat !== undefined && lng !== undefined && inOperatingArea({ lat, lng }) ? { lat, lng } : null;
  const match = INTENTS.find(([pattern]) => pattern.test(message));
  if (!match) return say('I can only help with Frigga Aqua: your orders and their live location, delivery times, prices, tankers, payments and refunds. Could you ask that another way?', [{ label: 'Contact', to: '/contact' }], DEFAULT_SUGGESTIONS);
  const [, handler] = match;
  // General answers take no arguments, "hello" takes the user, and lookups take all three.
  return handler(user, message, at);
}
