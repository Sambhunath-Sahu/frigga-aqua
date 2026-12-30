import { Supplier } from '../models/index.js';
import { emitToAdmins, emitToUser } from '../realtime/socket.js';
import { notify } from './notification.service.js';

const COPY = {
  ACCEPTED: ['accepted', 'The supplier has accepted it.'],
  PREPARING: ['being prepared', 'The supplier is getting it ready.'],
  DRIVER_ASSIGNED: ['assigned to a driver', 'A driver has been assigned.'],
  DISPATCHED: ['dispatched', 'The tanker has left the supplier.'],
  OUT_FOR_DELIVERY: ['out for delivery', 'It is on the way to you.'],
  ARRIVED: ['at your location', 'The tanker has arrived.'],
  FILLING: ['being filled', 'Filling is in progress.'],
  DELIVERED: ['delivered', 'Please confirm the delivery, or raise a complaint if something is wrong.'],
  REJECTED: ['declined', 'The supplier could not take it.'],
  CANCELLED: ['cancelled', ''],
  EXPIRED: ['closed because payment was not completed', 'You have not been charged. Any late payment is refunded automatically.'],
};
// Emailing every step would be noise. In-app notifications cover the rest.
const EMAIL_ON = new Set(['ACCEPTED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'REJECTED', 'CANCELLED']);

const noun = (kind) => (kind === 'order' ? 'Order' : 'Tanker booking');
const event = (kind, doc) => ({ kind, id: doc._id, number: doc.number, status: doc.status });
const ownerOf = async (doc) => (await Supplier.findById(doc.supplier).select('owner businessName').lean());

/** A new order or booking is ready for the supplier (COD placed, or online payment verified). */
export async function announceNew(kind, doc) {
  const supplier = await ownerOf(doc);
  emitToUser(supplier.owner, 'order:new', event(kind, doc));
  emitToUser(doc.customer, 'order:updated', event(kind, doc));
  emitToAdmins('order:new', event(kind, doc));
  await notify(doc.customer, {
    type: 'order_placed', title: `${noun(kind)} ${doc.number} placed`, email: true, link: `/orders/${kind}/${doc._id}`,
    body: `We have sent it to ${supplier.businessName}. Total ₹${(doc.totalPaise / 100).toFixed(2)}, ${doc.paymentMethod === 'cod' ? 'payable on delivery' : 'paid online'}.`,
  });
  await notify(supplier.owner, {
    type: 'new_order', title: `New ${noun(kind).toLowerCase()} ${doc.number}`, email: true, link: '/supplier/orders',
    body: `Delivery to ${doc.address.locality}, ${doc.distanceKm} km away. Accept or reject it from your dashboard.`,
  });
}

export async function announce(kind, doc, actorRole) {
  const [title, text] = COPY[doc.status] ?? [];
  const supplier = await ownerOf(doc);
  for (const id of [supplier.owner, doc.customer]) emitToUser(id, 'order:updated', event(kind, doc));
  emitToAdmins('order:updated', event(kind, doc));
  if (!title) return;
  if (actorRole !== 'customer') {
    await notify(doc.customer, {
      type: 'order_update', title: `${noun(kind)} ${doc.number} is ${title}`, link: `/orders/${kind}/${doc._id}`,
      body: [text, doc.closeReason && `Reason: ${doc.closeReason}`].filter(Boolean).join(' '), email: EMAIL_ON.has(doc.status),
    });
  }
  if (doc.status === 'CANCELLED' && actorRole !== 'supplier') {
    await notify(supplier.owner, {
      type: 'order_cancelled', title: `${noun(kind)} ${doc.number} was cancelled`, body: doc.closeReason, link: '/supplier/orders', email: true,
    });
  }
}
