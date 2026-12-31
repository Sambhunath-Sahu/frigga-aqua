import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { inTransaction } from '../config/db.js';
import { RefreshToken, Supplier, User } from '../models/index.js';
import { disconnectUser } from '../realtime/socket.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../utils/errors.js';
import { randomToken, sha256 } from '../utils/crypto.js';
import { toPoint } from '../utils/geo.js';
import { sendEmail } from './email.service.js';
import { notifyAdmins } from './notification.service.js';

const BCRYPT_ROUNDS = env.APP_ENV === 'test' ? 4 : 12;
export const hashPassword = (p) => bcrypt.hash(p, BCRYPT_ROUNDS);
// Compared against when the email is unknown, so response time does not reveal which accounts exist.
const DUMMY_HASH = bcrypt.hashSync(randomToken(), BCRYPT_ROUNDS);

const accessTokenFor = (user) => jwt.sign(
  { v: user.tokenVersion, role: user.role },
  env.JWT_ACCESS_SECRET,
  { subject: user.id, expiresIn: `${env.ACCESS_TOKEN_MINUTES}m`, algorithm: 'HS256' },
);

export async function startSession(user, family = crypto.randomUUID()) {
  const refreshToken = randomToken();
  await RefreshToken.create({
    user: user._id, tokenHash: sha256(refreshToken), family,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 86400_000),
  });
  return { accessToken: accessTokenFor(user), refreshToken, user: user.toPublic() };
}

async function assertUnique({ email, phone }) {
  const existing = await User.findOne({ $or: [{ email }, { phone }] }).lean();
  if (existing) {
    const field = existing.email === email ? 'email' : 'mobile number';
    throw conflict(`An account with this ${field} already exists`, 'DUPLICATE_ACCOUNT');
  }
}

export async function registerCustomer({ name, email, phone, password }) {
  await assertUnique({ email, phone });
  const user = await User.create({ name, email, phone, passwordHash: await hashPassword(password), role: 'customer' });
  await sendVerification(user);
  return startSession(user);
}

/** Creates a supplier and its owner's sign-in. Used by the public form and by admins, and always starts as pending. */
export async function createSupplier({ password, lat, lng, ownerName, email, phone, ...business }) {
  await assertUnique({ email, phone });
  const passwordHash = await hashPassword(password);
  return inTransaction(async (session) => {
    const [u] = await User.create([{ name: ownerName, email, phone, passwordHash, role: 'supplier' }], { session });
    const [supplier] = await Supplier.create([{ ...business, owner: u._id, ownerName, email, phone, location: toPoint({ lat, lng }) }], { session });
    return { user: u, supplier };
  });
}

export async function registerSupplier(body) {
  const { user, supplier: business } = await createSupplier(body);
  await sendVerification(user);
  await notifyAdmins({
    type: 'supplier_application', title: 'New supplier application', email: true,
    body: `${business.businessName} (${business.locality}) has applied and needs review.`, link: '/admin/suppliers',
  });
  return startSession(user);
}

export async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  // Demo accounts share a published password, so they stop working the moment the demo is switched off.
  if (!env.DEMO_MODE && env.isDeployed && email.endsWith('@demo.local')) throw unauthorized('Email or password is incorrect', 'INVALID_CREDENTIALS');
  if (!user || !valid) throw unauthorized('Email or password is incorrect', 'INVALID_CREDENTIALS');
  if (!user.isActive) throw forbidden('This account has been deactivated. Please contact support.', 'ACCOUNT_DISABLED');
  return startSession(user);
}

/** One-click sign-in to a shared demo account. It exists only while the demo is on, which production refuses. */
export async function demoLogin(role, enabled = env.DEMO_MODE) {
  // Turned back on here, in case a visitor deactivated it from the admin panel.
  const user = enabled && await User.findOneAndUpdate({ email: `${role}@demo.local`, role }, { isActive: true }, { returnDocument: 'after' });
  if (!user) throw notFound('Demo account');
  return startSession(user);
}

const REUSE_GRACE_MS = 10_000;

/**
 * Rotates a refresh token. Each token works once. If a used one comes back later, someone has copied
 * it, so the whole family is revoked. The short grace period covers two tabs refreshing together.
 */
export async function refresh(token) {
  if (!token) throw unauthorized('Please sign in', 'NO_SESSION');
  const tokenHash = sha256(token);
  const claimed = await RefreshToken.findOneAndUpdate(
    { tokenHash, usedAt: null, expiresAt: { $gt: new Date() } }, { usedAt: new Date() },
  );
  const record = claimed ?? await RefreshToken.findOne({ tokenHash });
  if (!record || record.expiresAt < new Date()) throw unauthorized('Please sign in again', 'NO_SESSION');
  if (!claimed && Date.now() - record.usedAt > REUSE_GRACE_MS) {
    await RefreshToken.deleteMany({ family: record.family });
    logger.warn({ user: record.user }, 'Refresh token reuse detected, session family revoked');
    throw unauthorized('Please sign in again', 'SESSION_REVOKED');
  }
  const user = await User.findById(record.user);
  if (!user?.isActive) throw unauthorized('Please sign in again', 'NO_SESSION');
  return startSession(user, record.family);
}

export async function logout(token) {
  const record = token && await RefreshToken.findOne({ tokenHash: sha256(token) });
  if (record) await RefreshToken.deleteMany({ family: record.family });
}

/** Ends every session a user has: refresh tokens, access tokens and open sockets. */
export async function revokeAllSessions(userId) {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
  await RefreshToken.deleteMany({ user: userId });
  disconnectUser(userId);
}

async function sendAccountEmail(user, path, subject, body, linkText) {
  if (!env.emailConfigured) {
    // Without a provider nothing is sent. Local developers get the link in the console instead.
    if (env.APP_ENV === 'development') logger.info(`[dev only, no email sent] ${subject}: ${env.CLIENT_URL}${path}`);
    return false;
  }
  try {
    await sendEmail({ to: user.email, subject, body, link: path, linkText });
    return true;
  } catch (err) {
    logger.error({ err: err.message }, 'Account email was not accepted by the provider');
    return false;
  }
}

export async function sendVerification(user) {
  const token = randomToken();
  await User.updateOne({ _id: user._id }, { verifyTokenHash: sha256(token), verifyTokenExpires: new Date(Date.now() + 86400_000) });
  return sendAccountEmail(user, `/verify-email?token=${token}`, 'Verify your email',
    'Confirm this email address for your Frigga Aqua account. The link works for 24 hours.', 'Verify email');
}

export async function verifyEmail(token) {
  const user = await User.findOneAndUpdate(
    { verifyTokenHash: sha256(token), verifyTokenExpires: { $gt: new Date() } },
    { $set: { emailVerifiedAt: new Date() }, $unset: { verifyTokenHash: 1, verifyTokenExpires: 1 } },
  );
  if (!user) throw badRequest('This link is invalid or has expired', 'INVALID_TOKEN');
}

export async function forgotPassword(email) {
  const user = await User.findOne({ email, isActive: true });
  if (!user) return; // The API gives the same answer either way.
  const token = randomToken();
  await User.updateOne({ _id: user._id }, { resetTokenHash: sha256(token), resetTokenExpires: new Date(Date.now() + 3600_000) });
  await sendAccountEmail(user, `/reset-password?token=${token}`, 'Reset your password',
    'Use this link within one hour to choose a new password. If you did not ask for it, ignore this email.', 'Reset password');
}

export async function resetPassword({ token, password }) {
  const passwordHash = await hashPassword(password);
  const user = await User.findOneAndUpdate(
    { resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() } },
    { $set: { passwordHash }, $unset: { resetTokenHash: 1, resetTokenExpires: 1 } },
  );
  if (!user) throw badRequest('This link is invalid or has expired', 'INVALID_TOKEN');
  await revokeAllSessions(user._id);
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  // The demo logins are public, so one visitor must not lock everyone else out.
  if (user.email.endsWith('@demo.local')) throw forbidden('The shared demo password cannot be changed', 'DEMO_ACCOUNT');
  if (!await bcrypt.compare(currentPassword, user.passwordHash)) {
    throw badRequest('Current password is incorrect', 'INVALID_CREDENTIALS');
  }
  await User.updateOne({ _id: userId }, { passwordHash: await hashPassword(newPassword) });
  await revokeAllSessions(userId);
  return startSession(await User.findById(userId));
}
