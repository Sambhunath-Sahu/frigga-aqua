import { ACTIVE_STATUSES, FAILED_STATUSES, TIMEZONE } from '../constants.js';
import { Complaint, Order, Payment, Supplier, Tanker, TankerBooking, User } from '../models/index.js';

/** Midnight today, and the first of this month, on the Bengaluru calendar whatever the server's clock zone is. */
function calendar(now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(now);
  return { today: new Date(`${day}T00:00:00+05:30`), month: new Date(`${day.slice(0, 7)}-01T00:00:00+05:30`) };
}

const VISIBLE = { $nin: ['PAYMENT_PENDING', 'EXPIRED'] };
const sumIf = (cond, value) => ({ $sum: { $cond: [cond, value, 0] } });

async function summarise(Model, match) {
  const { today, month } = calendar();
  const delivered = { $eq: ['$status', 'DELIVERED'] };
  const earned = { $and: [delivered, { $not: ['$refundedAt'] }] };
  const [row] = await Model.aggregate([
    { $match: { ...match, status: VISIBLE } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        pending: sumIf({ $eq: ['$status', 'PENDING'] }, 1),
        active: sumIf({ $in: ['$status', ACTIVE_STATUSES] }, 1),
        completed: sumIf(delivered, 1),
        failed: sumIf({ $in: ['$status', FAILED_STATUSES] }, 1),
        today: sumIf({ $gte: ['$createdAt', today] }, 1),
        grossPaise: sumIf(earned, '$totalPaise'),
        commissionPaise: sumIf(earned, '$commissionPaise'),
        monthGrossPaise: sumIf({ $and: [earned, { $gte: ['$deliveredAt', month] }] }, '$totalPaise'),
        monthCommissionPaise: sumIf({ $and: [earned, { $gte: ['$deliveredAt', month] }] }, '$commissionPaise'),
      },
    },
    { $project: { _id: 0 } },
  ]);
  return row ?? {
    total: 0, pending: 0, active: 0, completed: 0, failed: 0, today: 0, grossPaise: 0, commissionPaise: 0, monthGrossPaise: 0, monthCommissionPaise: 0,
  };
}

const add = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]]));

async function series(match, unit, since) {
  const format = unit === 'day' ? '%Y-%m-%d' : '%Y-%m';
  const run = (Model) => Model.aggregate([
    { $match: { ...match, status: VISIBLE, createdAt: { $gte: since } } },
    { $group: { _id: { $dateToString: { date: '$createdAt', format, timezone: TIMEZONE } }, n: { $sum: 1 } } },
  ]);
  const [orders, bookings] = await Promise.all([run(Order), run(TankerBooking)]);
  const o = new Map(orders.map((r) => [r._id, r.n]));
  const b = new Map(bookings.map((r) => [r._id, r.n]));
  return (key) => ({ period: key, orders: o.get(key) ?? 0, bookings: b.get(key) ?? 0 });
}

async function trends(match) {
  const { today, month } = calendar();
  const key = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(d);
  const days = Array.from({ length: 14 }, (_, i) => new Date(today.getTime() - (13 - i) * 86400_000));
  const [y, m] = key(month).split('-').map(Number);
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(y, m - 1 - (5 - i), 1)).toISOString().slice(0, 7));
  const [day, mon] = await Promise.all([series(match, 'day', days[0]), series(match, 'month', new Date(`${months[0]}-01T00:00:00+05:30`))]);
  return { daily: days.map((d) => day(key(d))), monthly: months.map(mon) };
}

export async function supplierOverview(supplier) {
  const match = { supplier: supplier._id };
  const [orders, bookings, trend] = await Promise.all([summarise(Order, match), summarise(TankerBooking, match), trends(match)]);
  const total = add(orders, bookings);
  return {
    orders, bookings, total, ...trend,
    revenuePaise: total.grossPaise, commissionPaise: total.commissionPaise, earningsPaise: total.grossPaise - total.commissionPaise,
    monthEarningsPaise: total.monthGrossPaise - total.monthCommissionPaise,
    ratingAvg: supplier.ratingAvg, ratingCount: supplier.ratingCount,
  };
}

export async function adminOverview() {
  const [orders, bookings, trend, customers, suppliers, activeSuppliers, pendingSuppliers, pendingTankers, openComplaints, failedRefunds, testPayments] = await Promise.all([
    summarise(Order, {}), summarise(TankerBooking, {}), trends({}),
    User.countDocuments({ role: 'customer' }), Supplier.countDocuments(), Supplier.countDocuments({ status: 'approved' }),
    Supplier.countDocuments({ status: 'pending' }), Tanker.countDocuments({ status: 'pending', deletedAt: null }),
    Complaint.countDocuments({ status: { $in: ['open', 'in_review'] } }), Payment.countDocuments({ status: 'refund_failed' }),
    Payment.countDocuments({ mode: 'test' }),
  ]);
  const total = add(orders, bookings);
  return {
    customers, suppliers, activeSuppliers, orders, bookings, total, ...trend,
    grossPaise: total.grossPaise, platformRevenuePaise: total.commissionPaise, monthPlatformRevenuePaise: total.monthCommissionPaise,
    attention: { pendingSuppliers, pendingTankers, openComplaints, failedRefunds }, testPayments,
  };
}
