import { Supplier } from '../models/index.js';
import { emitToAdmins } from '../realtime/socket.js';
import { notify, notifyAdmins } from './notification.service.js';

export async function announceComplaint(c) {
  emitToAdmins('complaint:new', { id: c._id, number: c.number });
  const supplier = await Supplier.findById(c.supplier).select('owner').lean();
  const about = `${c.category.replaceAll('_', ' ')} on ${c.targetNumber}`;
  await notifyAdmins({ type: 'complaint', title: `Complaint ${c.number}`, body: about, link: '/admin/complaints', email: true });
  await notify(supplier.owner, { type: 'complaint', title: `A customer raised complaint ${c.number}`, body: about, link: '/supplier/complaints' });
}
