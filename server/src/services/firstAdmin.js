import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { User } from '../models/index.js';
import { registerCustomer } from '../validators/index.js';
import { hashPassword } from './auth.service.js';

/**
 * Creates the first admin from the ADMIN_* settings. Does nothing once any admin exists, so changing the settings
 * later can never add a second one or take an account over.
 */
export async function ensureFirstAdmin(from = env) {
  const input = { name: from.ADMIN_NAME ?? 'Admin', email: from.ADMIN_EMAIL, phone: from.ADMIN_PHONE, password: from.ADMIN_PASSWORD };
  if (!input.email || !input.password || await User.exists({ role: 'admin' })) return false;
  const parsed = registerCustomer.body.safeParse(input);
  const problems = parsed.success ? [] : parsed.error.issues.map((i) => `ADMIN_${String(i.path[0]).toUpperCase()}: ${i.message}`);
  if (input.password.length < 12) problems.push('ADMIN_PASSWORD: use at least 12 characters');
  if (!problems.length && await User.exists({ $or: [{ email: parsed.data.email }, { phone: parsed.data.phone }] })) problems.push('an account with that email or mobile number already exists');
  if (problems.length) { logger.error({ problems }, 'First admin was not created'); return false; }
  const { name, email, phone, password } = parsed.data;
  await User.create({ name, email, phone, role: 'admin', emailVerifiedAt: new Date(), passwordHash: await hashPassword(password) });
  logger.info('First admin created. You can now remove ADMIN_PASSWORD from the settings.');
  return true;
}
