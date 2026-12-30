import crypto from 'node:crypto';

export const randomToken = () => crypto.randomBytes(32).toString('base64url');
export const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
export const hmacHex = (secret, body) => crypto.createHmac('sha256', secret).update(body).digest('hex');

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// No 0/O/1/I, so a customer can read the number out over the phone.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function referenceNo(prefix) {
  return `${prefix}-${Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % 32]).join('')}`;
}
