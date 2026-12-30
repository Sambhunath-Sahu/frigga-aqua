import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Notification, User } from '../models/index.js';
import { emitToUser } from '../realtime/socket.js';
import { sendEmail } from './email.service.js';

const pending = new Set();
/** Waits for background email attempts. Used on shutdown and in tests. */
export const flushEmails = () => Promise.allSettled([...pending]);

function deliverInBackground(notification, to, message) {
  const job = sendEmail({ to, ...message })
    .then(() => ({ status: 'accepted' }))
    .catch((err) => {
      logger.error({ err: err.message, notification: notification.id }, 'Email was not accepted by the provider');
      return { status: 'failed', error: err.message.slice(0, 300) };
    })
    .then((email) => Notification.updateOne({ _id: notification._id }, { email: { ...email, at: new Date() } }))
    .catch((err) => logger.error({ err }, 'Could not record email status'));
  pending.add(job);
  job.finally(() => pending.delete(job));
}

/** Saves an in-app notification, pushes it over the socket, and optionally emails it with a tracked status. */
export async function notify(userId, { type, title, body, link, email = false }) {
  try {
    const status = !email ? 'not_requested' : env.emailConfigured ? 'queued' : 'not_configured';
    const n = await Notification.create({ user: userId, type, title, body, link, email: { status } });
    emitToUser(userId, 'notification', { _id: n._id, type, title, body, link });
    if (status === 'queued') {
      const user = await User.findById(userId).select('email').lean();
      if (user) deliverInBackground(n, user.email, { subject: title, body, link });
    }
  } catch (err) {
    // A notification problem must never undo or fail the order it is about.
    logger.error({ err }, 'Notification failed');
  }
}

export async function notifyAdmins(message) {
  const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
  await Promise.all(admins.map((a) => notify(a._id, message)));
}
