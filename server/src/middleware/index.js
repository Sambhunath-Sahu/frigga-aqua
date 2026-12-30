import jwt from 'jsonwebtoken';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Supplier, User } from '../models/index.js';
import { AppError, badRequest, forbidden, isDuplicateKey, unauthorized } from '../utils/errors.js';

/** Verifies an access token and returns the live user. Shared by REST and Socket.IO. */
export async function userFromToken(token) {
  let claims;
  try {
    claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Your session has expired', 'TOKEN_INVALID');
  }
  const user = await User.findById(claims.sub);
  if (!user || user.tokenVersion !== claims.v) throw unauthorized('Your session has expired', 'TOKEN_INVALID');
  if (!user.isActive) throw forbidden('This account has been deactivated', 'ACCOUNT_DISABLED');
  return user;
}

/** requireAuth() for any signed-in user, requireAuth('admin') to restrict by role. */
export const requireAuth = (...roles) => async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  req.user = await userFromToken(token);
  if (roles.length && !roles.includes(req.user.role)) throw forbidden();
  next();
};

/** Uses the session if there is one, and carries on as a visitor if there is not. */
export async function optionalAuth(req, res, next) {
  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  if (token) req.user = await userFromToken(token);
  next();
}

export async function loadSupplier(req, res, next) {
  req.supplier = await Supplier.findOne({ owner: req.user._id });
  if (!req.supplier) throw forbidden('No supplier profile for this account');
  next();
}

/**
 * Validates and replaces input. Handlers read only req.valid, so unknown fields and query operators such
 * as {"$gt": ""} never reach a database query: Zod either rejects them or strips them.
 */
export const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  const details = [];
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (result.success) req.valid[part] = result.data;
    else details.push(...result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  }
  if (details.length) throw badRequest(details[0].message, 'VALIDATION_ERROR', details);
  next();
};

/** Second line of defence: refuse any body carrying MongoDB operators, wherever they are nested. */
export function rejectOperators(req, res, next) {
  const bad = (v) => v && typeof v === 'object'
    && Object.entries(v).some(([k, child]) => k.startsWith('$') || k.includes('.') || bad(child));
  if (bad(req.body)) throw badRequest('Request contains characters that are not allowed', 'INVALID_INPUT');
  next();
}

const limiter = (opts) => rateLimit({
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => !env.RATE_LIMIT_ENABLED,
  handler: (req, res) => res.status(429).json({
    success: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait and try again.' },
  }),
  ...opts,
});
const emailKey = (req) => String(req.body?.email ?? '').toLowerCase().slice(0, 200);

export const apiLimiter = limiter({ windowMs: 60_000, limit: 300 });
// Keyed by address and account together, so one attacker cannot lock out everyone behind the same network.
export const authLimiter = limiter({
  windowMs: 15 * 60_000, limit: 10, keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${emailKey(req)}`,
  skipSuccessfulRequests: true,
});
// X-Forwarded-For can be forged by calling the API host directly, so each account also has a limit of its own.
export const accountLimiter = limiter({
  windowMs: 15 * 60_000, limit: 30, keyGenerator: (req) => `account|${emailKey(req)}`, skipSuccessfulRequests: true,
});
export const assistantLimiter = limiter({ windowMs: 60_000, limit: 30 });
export const emailLimiter = limiter({
  windowMs: 60 * 60_000, limit: 5, keyGenerator: (req) => req.user?.id ?? (emailKey(req) || ipKeyGenerator(req.ip)),
});

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const singleUpload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 10 },
}).single('file');

export function notFoundHandler(req, res) {
  res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let e = err;
  if (isDuplicateKey(err)) {
    const field = Object.keys(err.keyPattern ?? {})[0] ?? 'value';
    e = new AppError(409, 'DUPLICATE', `That ${field.replace(/([A-Z])/g, ' $1').toLowerCase()} is already in use`, { field });
  } else if (err.name === 'ValidationError') {
    e = badRequest(Object.values(err.errors)[0]?.message ?? 'Invalid data', 'VALIDATION_ERROR');
  } else if (err.name === 'CastError') {
    e = badRequest('Invalid identifier', 'VALIDATION_ERROR');
  } else if (err instanceof multer.MulterError) {
    e = badRequest(err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 5 MB' : 'Upload failed', 'UPLOAD_ERROR');
  } else if (err.type === 'entity.parse.failed') {
    e = badRequest('Request body is not valid JSON', 'INVALID_JSON');
  } else if (err.type === 'entity.too.large') {
    e = new AppError(413, 'TOO_LARGE', 'Request is too large');
  }
  const status = e instanceof AppError ? e.status : 500;
  if (status >= 500) (req.log ?? logger).error({ err, reqId: req.id }, 'Request failed');
  res.status(status).json({
    success: false,
    error: {
      code: e instanceof AppError ? e.code : 'INTERNAL_ERROR',
      message: e instanceof AppError ? e.message : 'Something went wrong on our side. Please try again.',
      ...(e instanceof AppError && e.details && { details: e.details }),
      requestId: req.id,
    },
  });
}
