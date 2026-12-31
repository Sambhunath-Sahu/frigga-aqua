import { env } from '../config/env.js';
import * as auth from '../services/auth.service.js';
import { badRequest } from '../utils/errors.js';
import { created, ok } from '../utils/http.js';

const COOKIE = 'fa_refresh';
// The browser talks to the API through the frontend's own domain (Vercel rewrite), so this is a
// first-party cookie and SameSite=Lax works in every browser, Safari included.
const cookieOptions = { httpOnly: true, secure: env.isDeployed, sameSite: 'lax', path: '/api/auth' };

const send = (res, session, reply = ok) => {
  const { refreshToken, ...body } = session;
  res.cookie(COOKIE, refreshToken, { ...cookieOptions, maxAge: env.REFRESH_TOKEN_DAYS * 86400_000 });
  return reply(res, body);
};
// Cross-site forms cannot set custom headers, so this stops them using the cookie.
const assertAppRequest = (req) => {
  if (req.get('X-Requested-With') !== 'FriggaAqua') throw badRequest('Missing request header', 'CSRF_CHECK_FAILED');
};

export const registerCustomer = async (req, res) => send(res, await auth.registerCustomer(req.valid.body), created);
export const registerSupplier = async (req, res) => send(res, await auth.registerSupplier(req.valid.body), created);
export const demoLogin = async (req, res) => send(res, await auth.demoLogin(req.valid.body.role));
export const login = async (req, res) => send(res, await auth.login(req.valid.body));

export async function refresh(req, res) {
  assertAppRequest(req);
  try {
    send(res, await auth.refresh(req.cookies[COOKIE]));
  } catch (err) {
    if (err.status === 401) res.clearCookie(COOKIE, cookieOptions);
    throw err;
  }
}
export async function logout(req, res) {
  assertAppRequest(req);
  await auth.logout(req.cookies[COOKIE]);
  res.clearCookie(COOKIE, cookieOptions);
  ok(res, { signedOut: true });
}

export const me = async (req, res) => ok(res, req.user.toPublic());
export const verifyEmail = async (req, res) => { await auth.verifyEmail(req.valid.body.token); ok(res, { verified: true }); };
export const resendVerification = async (req, res) => {
  if (req.user.emailVerifiedAt) throw badRequest('Your email is already verified');
  ok(res, { sent: await auth.sendVerification(req.user) });
};
export async function forgotPassword(req, res) {
  // Not awaited: the reply must take the same time whether or not the account exists.
  auth.forgotPassword(req.valid.body.email).catch((err) => req.log?.error({ err }, 'Password reset failed'));
  ok(res, { message: 'If that email has an account, a reset link is on its way.', emailConfigured: env.emailConfigured });
}
export const resetPassword = async (req, res) => { await auth.resetPassword(req.valid.body); ok(res, { reset: true }); };
export const changePassword = async (req, res) => send(res, await auth.changePassword(req.user._id, req.valid.body));
