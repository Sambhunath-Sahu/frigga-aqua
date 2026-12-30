import mongoose from 'mongoose';
import { WATER_USAGES } from '../constants.js';
import { env } from '../config/env.js';
import { inTransaction } from '../config/db.js';
import { logger } from '../config/logger.js';
import { STATES } from '../geography.js';
import { Complaint, FileAsset, Order, Payment, Product, Review, Supplier, Tanker, TankerBooking, User } from '../models/index.js';
import { hashPassword } from '../services/auth.service.js';
import { priceTanker } from '../services/discovery.service.js';
import { distanceKm, estimateEta, round1, toPoint } from '../utils/geo.js';
import { referenceNo } from '../utils/crypto.js';

// Invented names. None is meant to be a real business or person, and the app labels all of it "Demo data".
const VENDORS = ['Neerdhara', 'Jalmitra', 'Boondly', 'Tankersetu', 'Amritkund', 'Shuddhjal', 'Nadiyaan', 'Jheelwala', 'Varshajal', 'Himboond', 'Jalvahan', 'Neelganga'];
const FIRST = ['Aarav', 'Ananya', 'Vihaan', 'Diya', 'Arjun', 'Ishita', 'Kabir', 'Meera', 'Rohan', 'Sneha', 'Farhan', 'Zoya', 'Harpreet', 'Simran', 'Joseph', 'Maria', 'Karthik', 'Lakshmi', 'Tenzin', 'Priya', 'Sandeep', 'Kavya', 'Imran', 'Nandini'];
const LAST = ['Sharma', 'Nair', 'Reddy', 'Das', 'Patel', 'Singh', 'Khan', 'Fernandes', 'Iyer', 'Bose', 'Gupta', 'Naik', 'Verma', 'Rao', 'Lepcha', 'Joshi'];
const HOMES = ['Lakeview Residency', 'Green Meadows', 'Sunrise Apartments', 'Shanti Kunj', 'Palm Grove', 'Riverside Enclave', 'Silver Oak Homes', 'Lotus Heights'];
const BIG = new Set(['Mumbai', 'New Delhi', 'Bengaluru', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune', 'Ahmedabad']);
// Suppliers are placed inland of a city centre that sits on the coast. East coast goes west (-1), west coast goes east (1).
const COAST = { Visakhapatnam: -1, Chennai: -1, Puducherry: -1, Mumbai: 1, Panaji: 1, Mangaluru: 1, Kochi: 1, Thiruvananthapuram: 1, Kozhikode: 1, Daman: 1, 'Sri Vijaya Puram (Port Blair)': -1 };
const COSTLY = { Ladakh: 1.45, Lakshadweep: 1.5, 'Andaman and Nicobar Islands': 1.35, Delhi: 1.12, Maharashtra: 1.1, 'Arunachal Pradesh': 1.2, Mizoram: 1.2, Sikkim: 1.2, Bihar: 0.85, Odisha: 0.9, 'Uttar Pradesh': 0.88 };

const PRODUCTS = [['Water can', '20L', 7000, 80], ['Water jug', '10L', 5500, 50], ['Water jar', '5L', 4000, 60], ['Water bottle', '2L', 2800, 110], ['Water bottle', '1L', 1900, 160], ['Water bottle', '500ml', 1000, 240], ['Dispenser pack, 50 cans', 'BULK', 325000, 6]];
const TANKERS = [[1000, 45000], [2000, 62000], [5000, 95000], [10000, 155000], [12000, 178000], [20000, 265000]];
const SAMPLE = {
  5: ['Arrived inside the promised time and the seal was intact.', 'Driver called before reaching. Smooth delivery.', 'Ordering again, no complaints at all.', 'Clean cans and exact change. Very good service.', 'Live tracking matched what we saw at the gate.'],
  4: ['Good water, reached about ten minutes late.', 'Polite driver. The can was a little dusty outside.', 'Fair price for this area.', 'Good service, but the slot I wanted was full.'],
  3: ['Delivery was fine, but it took a follow-up call.', 'Average. It came near the end of the estimate.'],
  2: ['Came much later than the estimate.', 'One can had a loose cap. It was replaced the next day.'],
};
const USAGES = WATER_USAGES;
const DAY = 86400_000;

/** Repeatable randomness, so every run builds the same demo. */
function dice(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const next = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0; const t = h ^ (h >>> 13); return (t >>> 0) / 4294967296; };
  return { next, int: (a, b) => a + Math.floor(next() * (b - a + 1)), pick: (list) => list[Math.floor(next() * list.length)] };
}
const compass = (dLat, dLng) => { const ns = Math.abs(dLat) > Math.abs(dLng) / 2 ? (dLat > 0 ? 'North' : 'South') : ''; const ew = Math.abs(dLng) > Math.abs(dLat) / 2 ? (dLng > 0 ? 'East' : 'West') : ''; return [ns, ew].filter(Boolean).join(' '); };
const near = (d, city, km) => {
  const angle = d.next() * 2 * Math.PI;
  const dLat = (Math.sin(angle) * km) / 111;
  let dLng = (Math.cos(angle) * km) / (111 * Math.cos((city.lat * Math.PI) / 180));
  if (COAST[city.name]) dLng = Math.abs(dLng) * COAST[city.name];
  return { lat: city.lat + dLat, lng: city.lng + dLng, side: compass(dLat, dLng) };
};
const id = () => new mongoose.Types.ObjectId();
const stamp = (at) => ({ createdAt: at, updatedAt: at });

/** A finished delivery, its cash payment and, usually, the customer's rating. All three agree with each other. */
function pastDelivery(d, { supplier, customer, products, tankers, rate = 0.85, daysAgo = d.int(2, 85) }) {
  const kind = tankers.length && (!products.length || d.next() < 0.4) ? 'booking' : 'order';
  const address = customer.addresses[0];
  const km = distanceKm(supplier.location, address.location);
  const at = new Date(Date.now() - daysAgo * DAY + d.int(0, 10) * 3600_000);
  const deliveredAt = new Date(at.getTime() + d.int(35, 110) * 60_000);
  const { label, isDefault, _id: ignored, ...place } = address;
  const flow = kind === 'order' ? ['PENDING', 'ACCEPTED', 'PREPARING', 'DRIVER_ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED'] : ['PENDING', 'ACCEPTED', 'DRIVER_ASSIGNED', 'DISPATCHED', 'OUT_FOR_DELIVERY', 'ARRIVED', 'FILLING', 'DELIVERED'];
  const doc = {
    _id: id(), number: referenceNo(kind === 'order' ? 'FAW' : 'FAT'), customer: customer._id, supplier: supplier._id, status: 'DELIVERED',
    history: flow.map((status, i) => ({ status, at: new Date(at.getTime() + ((deliveredAt - at) * i) / (flow.length - 1)), by: i ? 'supplier' : 'customer' })),
    address: { ...place, contactName: customer.name, contactPhone: customer.phone }, distanceKm: round1(km), eta: estimateEta({ km, prepMinutes: supplier.prepMinutes, vehicle: kind === 'order' ? 'can' : 'tanker' }),
    paymentMethod: 'cod', driver: { name: supplier.drivers[0].name, phone: supplier.drivers[0].phone }, deliveredAt, customerConfirmedAt: deliveredAt, ...stamp(at), updatedAt: deliveredAt,
  };
  if (kind === 'order') {
    const p = d.pick(products.slice(0, 6));
    const quantity = d.int(1, 5);
    p.soldCount += quantity;
    const itemsPaise = p.pricePaise * quantity;
    const deliveryPaise = itemsPaise >= supplier.freeDeliveryAbovePaise ? 0 : supplier.deliveryFeePaise;
    Object.assign(doc, { items: [{ product: p._id, name: p.name, size: p.size, quantity, pricePaise: p.pricePaise, linePaise: itemsPaise }], itemsPaise, deliveryPaise, totalPaise: itemsPaise + deliveryPaise });
  } else {
    const t = d.pick(tankers);
    const price = priceTanker(t, km);
    Object.assign(doc, {
      tanker: t._id, registrationNumber: t.registrationNumber, capacityLitres: t.capacityLitres, usage: d.pick(USAGES), deliveryType: 'immediate', startsAt: at, endsAt: new Date(at.getTime() + t.tripMinutes * 60_000),
      waterSource: t.waterSource, waterSourceDetails: t.waterSourceDetails, potableVerified: Boolean(t.potableVerifiedUntil), nonPotableAcknowledged: !t.potableVerifiedUntil,
      basePricePaise: price.basePaise, distancePricePaise: price.distancePaise, totalPaise: price.totalPaise,
    });
  }
  const payment = { _id: id(), kind, target: doc._id, targetNumber: doc.number, customer: customer._id, supplier: supplier._id, amountPaise: doc.totalPaise, method: 'cod', mode: 'none', status: 'cod_collected', paidAt: deliveredAt, ...stamp(at) };
  doc.payment = payment._id;
  let review = null;
  if (d.next() < rate) {
    const roll = d.next();
    const rating = roll < 0.55 ? 5 : roll < 0.86 ? 4 : roll < 0.96 ? 3 : 2;
    review = { customer: customer._id, supplier: supplier._id, kind, target: doc._id, rating, comment: d.next() < 0.8 ? d.pick(SAMPLE[rating]) : undefined, isDemo: true, ...stamp(new Date(deliveredAt.getTime() + d.int(1, 20) * 3600_000)) };
    doc.reviewed = true;
  }
  return { kind, doc, payment, review };
}
const applyRatings = (supplier, reviews) => {
  supplier.ratingCount = reviews.length;
  supplier.ratingAvg = reviews.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0;
};
const saveDeliveries = async (list, options) => {
  const of = (kind) => list.filter((x) => x.kind === kind).map((x) => x.doc);
  await Order.insertMany(of('order'), options);
  await TankerBooking.insertMany(of('booking'), options);
  await Payment.insertMany(list.map((x) => x.payment), options);
  await Review.insertMany(list.map((x) => x.review).filter(Boolean), options);
};

function buildCity(state, city, cityNo, passwordHash) {
  const d = dice(`${state.name}/${city.name}`);
  const slug = `${state.code}${cityNo}`.toLowerCase();
  const nextYear = new Date(Date.now() + 365 * DAY);
  const joined = (days) => stamp(new Date(Date.now() - days * DAY));
  const factor = COSTLY[state.name] ?? 1;
  const out = { users: [], files: [], suppliers: [], products: [], tankers: [], deliveries: [] };
  const person = () => `${d.pick(FIRST)} ${d.pick(LAST)}`;
  const place = (at) => ({ locality: `${city.name} ${at.side}`, city: city.name, state: state.name });

  const customers = Array.from({ length: BIG.has(city.name) ? 12 : 8 }, (_, i) => {
    const at = near(d, city, 1 + d.next() * 2);
    return {
      _id: id(), name: person(), email: `customer.${slug}.${i}@demo.local`, phone: `+9190002${String(cityNo * 20 + i).padStart(5, '0')}`, role: 'customer', passwordHash, emailVerifiedAt: new Date(), ...joined(d.int(90, 200)),
      addresses: [{ _id: id(), label: d.pick(['Home', 'Office']), line1: `Flat ${d.int(1, 9)}0${d.int(1, 8)}, ${d.pick(HOMES)}`, ...place(at), pincode: `${state.pin}0${String(d.int(1, 99)).padStart(3, '0')}`, location: toPoint(at), isDefault: true }],
    };
  });
  out.users.push(...customers);

  const first = d.int(0, VENDORS.length - 1);
  const services = [[true, true], [true, false], [false, true], [true, true], [true, false], [false, true], [true, true]].slice(0, BIG.has(city.name) ? 7 : 5);
  services.forEach(([drinkingWater, tankerWater], i) => {
    const at = near(d, city, 1.5 + d.next() * 2.5);
    const vendor = VENDORS[(first + i * 5) % VENDORS.length];
    const no = cityNo * 10 + i;
    const owner = { _id: id(), name: person(), email: `vendor.${slug}.${i}@demo.local`, phone: `+9190001${String(no).padStart(5, '0')}`, role: 'supplier', passwordHash, emailVerifiedAt: new Date(), ...joined(220) };
    const file = { _id: id(), owner: owner._id, visibility: 'private', storage: 'disk', key: 'demo.pdf', format: 'pdf', mimeType: 'application/pdf', originalName: 'demo.pdf' };
    const doc = (type) => ({ type, file: file._id, number: 'DEMO', expiresAt: nextYear, status: 'verified', reviewNote: 'Demo data, not a real document' });
    const supplier = {
      _id: id(), owner: owner._id, ownerName: owner.name, businessName: `${vendor} ${drinkingWater && tankerWater ? 'Water Services' : drinkingWater ? 'Drinking Water' : 'Tankers'}, ${city.name.replace(/ \(.*/, '')}`,
      email: owner.email, phone: owner.phone, address: `Demo depot, ${city.name} ${at.side}`, ...place(at), location: toPoint(at), businessType: d.pick(['individual', 'partnership', 'company']),
      services: { drinkingWater, tankerWater }, serviceRadiusKm: d.int(14, 25), prepMinutes: d.pick([10, 15, 20, 25]), deliveryFeePaise: d.pick([0, 1500, 2000, 3000]), freeDeliveryAbovePaise: d.pick([25000, 30000, 50000]),
      codSupported: true, acceptingOrders: true, isDemo: true, status: 'approved', approvedAt: new Date(Date.now() - 200 * DAY), complianceValidUntil: nextYear, ...joined(210),
      documents: ['identity_proof', 'business_registration', ...(drinkingWater ? ['fssai_licence'] : [])].map(doc),
      drivers: [0, 1].map((n) => ({ _id: id(), name: person(), phone: `+9190003${String(no * 2 + n).padStart(5, '0')}` })),
    };
    const own = factor * (0.92 + d.next() * 0.2);
    const products = !drinkingWater ? [] : PRODUCTS.map(([name, size, price, stock]) => ({ _id: id(), supplier: supplier._id, name, size, brand: vendor, stock: Math.max(4, Math.round(stock * (0.6 + d.next() * 0.8))), pricePaise: Math.round((price * own) / 100) * 100, soldCount: 0, ...joined(200) }));
    const tankers = !tankerWater ? [] : TANKERS.map(([capacityLitres, price], j) => {
      const potable = j === 3;
      return {
        _id: id(), supplier: supplier._id, registrationNumber: `${state.code}00DM${1000 + no * 6 + j}`, capacityLitres, waterSource: potable ? 'municipal_supply' : d.pick(['borewell', 'open_well', 'ro_plant']), waterSourceDetails: 'Demo source, not a real location',
        declaredPotable: potable, potableVerifiedUntil: potable ? nextYear : null, usages: USAGES, basePricePaise: Math.round((price * own) / 1000) * 1000, includedKm: 5, perKmPaise: 4000 + d.int(0, 4) * 500,
        serviceRadiusKm: supplier.serviceRadiusKm, tripMinutes: capacityLitres > 5000 ? 150 : 90, hours: i % 2 === 0 ? { from: 0, to: 24 } : { from: 6, to: 22 }, status: 'verified', available: true, complianceValidUntil: nextYear,
        documents: ['vehicle_rc', 'tanker_registration', ...(potable ? ['water_quality_report'] : [])].map(doc), ...joined(200),
      };
    });
    const deliveries = Array.from({ length: d.int(6, 11) }, () => pastDelivery(d, { supplier, customer: d.pick(customers), products, tankers }));
    applyRatings(supplier, deliveries.map((x) => x.review).filter(Boolean));
    out.users.push(owner); out.files.push(file); out.suppliers.push(supplier); out.products.push(...products); out.tankers.push(...tankers); out.deliveries.push(...deliveries);
  });
  return out;
}

/** Gives the three original demo accounts a realistic history, including orders waiting to be answered and to be rated. */
async function enrichOriginals() {
  const supplier = await Supplier.findOne({ email: 'supplier@demo.local', isDemo: true }).lean();
  const me = await User.findOne({ email: 'customer@demo.local' }).lean();
  me?.addresses.forEach((a) => Object.assign(a, { city: 'Bengaluru', state: 'Karnataka' }));
  if (!supplier || !me?.addresses.length || supplier.state) return;
  const names = { 'supplier@demo.local': 'Kaveri Boond Water Services', 'supplier2@demo.local': 'Koramangala Jal Drinking Water', 'supplier3@demo.local': 'Bellandur Jalvahan Tankers' };
  const home = { city: 'Bengaluru', state: 'Karnataka' };
  const d = dice('originals');
  const [products, tankers, neighbours] = await Promise.all([
    Product.find({ supplier: supplier._id, deletedAt: null }).lean(), Tanker.find({ supplier: supplier._id, deletedAt: null }).lean(), User.find({ email: /^customer\.ka\d+\.\d+@demo\.local$/, 'addresses.city': 'Bengaluru' }).lean(),
  ]);
  const stock = products.map((p) => ({ ...p, soldCount: 0 }));
  const with_ = (customer, extra) => pastDelivery(d, { supplier, customer, products: stock, tankers, ...extra });
  const mine = [with_(me, { rate: 0, daysAgo: 1, tankers: [] }), with_(me, { rate: 0, daysAgo: 4, products: [] }), with_(me, { rate: 1, daysAgo: 12 })];
  const others = neighbours.flatMap((c) => [with_(c, {}), with_(c, {})]);
  const waiting = neighbours.slice(0, 3).map((c, i) => {
    const x = with_(c, { rate: 0, tankers: [], daysAgo: 0 });
    const at = new Date(Date.now() - (i + 1) * 7 * 60_000);
    x.doc = { ...x.doc, status: i < 2 ? 'PENDING' : 'ACCEPTED', history: x.doc.history.slice(0, i < 2 ? 1 : 2).map((h) => ({ ...h, at })), driver: undefined, deliveredAt: undefined, customerConfirmedAt: undefined, ...stamp(at) };
    x.payment = { ...x.payment, status: 'cod_due', paidAt: undefined, ...stamp(at) };
    return x;
  });
  const all = [...mine, ...others, ...waiting];
  const reviews = all.map((x) => x.review).filter(Boolean);
  await inTransaction(async (session) => {
    const options = { session, timestamps: false };
    await saveDeliveries(all, options);
    if (others.length) {
      const { doc, kind } = others[0];
      await Complaint.insertMany([{ number: referenceNo('FAC'), customer: doc.customer, supplier: doc.supplier, kind, target: doc._id, targetNumber: doc.number, category: 'late_delivery', description: 'Demo complaint: the delivery came after the estimated time.', status: 'open', ...stamp(new Date(Date.now() - DAY)) }], options);
    }
    for (const p of stock.filter((x) => x.soldCount)) await Product.updateOne({ _id: p._id }, { $inc: { soldCount: p.soldCount } }, { session });
    const sum = supplier.ratingAvg * supplier.ratingCount + reviews.reduce((n, r) => n + r.rating, 0);
    const count = supplier.ratingCount + reviews.length;
    await Supplier.updateOne({ _id: supplier._id }, { ratingCount: count, ratingAvg: count ? sum / count : 0 }, { session });
    for (const [email, businessName] of Object.entries(names)) await Supplier.updateOne({ email, isDemo: true }, { ...home, businessName }, { session });
    await User.updateOne({ _id: me._id }, { $set: { 'addresses.$[].city': home.city, 'addresses.$[].state': home.state } }, { session });
  });
}

/**
 * Adds demo vendors, customers, deliveries and ratings to every city in geography.js. It only ever adds, one city
 * per transaction, and skips cities that are done, so it can be stopped and started again safely.
 */
export async function seedIndia({ only } = {}) {
  if (env.APP_ENV === 'production') throw new Error('Demo data is not allowed in production');
  const passwordHash = await hashPassword(env.DEMO_PASSWORD ?? 'DemoPass123');
  const done = new Set((await User.find({ email: /^vendor\..*\.0@demo\.local$/ }).select('email').lean()).map((u) => u.email));
  let cityNo = 0;
  let added = 0;
  for (const state of STATES) {
    for (const city of state.cities) {
      cityNo += 1;
      if (done.has(`vendor.${state.code}${cityNo}.0@demo.local`.toLowerCase()) || (only && !only.includes(city.name))) continue;
      const c = buildCity(state, city, cityNo, passwordHash);
      await inTransaction(async (session) => {
        const options = { session, timestamps: false };
        await User.insertMany(c.users, options);
        await FileAsset.insertMany(c.files, options);
        await Supplier.insertMany(c.suppliers, options);
        await Product.insertMany(c.products, options);
        await Tanker.insertMany(c.tankers, options);
        await saveDeliveries(c.deliveries, options);
      });
      added += 1;
    }
  }
  await enrichOriginals();
  if (added) logger.info({ cities: added }, 'Demo data added across India');
  return added;
}
