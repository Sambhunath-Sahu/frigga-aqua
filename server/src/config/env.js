import dotenv from 'dotenv';
import { z } from 'zod';

// Order matters: values already set by the host (Render) always win over files.
const appEnv = process.env.APP_ENV || 'development';
dotenv.config({ path: [`.env.${appEnv}`, '.env'], quiet: true });

const bool = (def) => z.enum(['true', 'false']).default(String(def)).transform((v) => v === 'true');
const optional = z.string().trim().optional().transform((v) => v || undefined);

const schema = z.object({
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  // Which database on that server. Lets the public demo and the real business share one cluster without mixing data.
  MONGODB_DB: z.string().trim().regex(/^[\w-]{1,38}$/, 'use letters, numbers, - and _ only').optional(),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  LOG_LEVEL: z.string().default('info'),

  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  ACCESS_TOKEN_MINUTES: z.coerce.number().default(15),
  REFRESH_TOKEN_DAYS: z.coerce.number().default(30),
  RATE_LIMIT_ENABLED: bool(true),

  REQUIRE_EMAIL_VERIFICATION: bool(false),
  SMTP_HOST: optional,
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  EMAIL_FROM: optional,

  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
  RAZORPAY_API_BASE: z.string().default('https://api.razorpay.com/v1'),

  CLOUDINARY_CLOUD_NAME: optional,
  CLOUDINARY_API_KEY: optional,
  CLOUDINARY_API_SECRET: optional,

  GEOCODER_URL: z.string().default('https://nominatim.openstreetmap.org'),
  GEOCODER_CONTACT: optional,

  PLATFORM_COMMISSION_PERCENT: z.coerce.number().min(0).max(100).default(0),
  // Fills an empty staging database with labelled demo suppliers. Never possible in production.
  DEMO_MODE: bool(false),
  DEMO_PASSWORD: optional,
  // Creates the first admin when the database has none. Remove ADMIN_PASSWORD once you have signed in.
  ADMIN_NAME: optional,
  ADMIN_EMAIL: optional,
  ADMIN_PHONE: optional,
  ADMIN_PASSWORD: optional,
  SUPPORT_EMAIL: optional,
  SUPPORT_PHONE: optional,
  BUSINESS_ADDRESS: optional,
}).superRefine((v, ctx) => {
  const fail = (message) => ctx.addIssue({ code: 'custom', message });
  const live = v.RAZORPAY_KEY_ID?.startsWith('rzp_live_');
  if (live && v.APP_ENV !== 'production') fail('Live Razorpay keys may only be used when APP_ENV=production');
  if (v.RAZORPAY_KEY_ID && !v.RAZORPAY_KEY_SECRET) fail('RAZORPAY_KEY_SECRET is required with RAZORPAY_KEY_ID');
  // In test mode the browser callback and the reconciler are enough. Real money also needs the webhook.
  if (live && !v.RAZORPAY_WEBHOOK_SECRET) fail('RAZORPAY_WEBHOOK_SECRET is required with live Razorpay keys');
  if (v.DEMO_MODE && v.APP_ENV === 'production') fail('DEMO_MODE is not allowed when APP_ENV=production');
  if (v.DEMO_MODE && v.APP_ENV === 'staging' && (v.DEMO_PASSWORD ?? '').length < 12) fail('DEMO_PASSWORD must be at least 12 characters');
  if (v.REQUIRE_EMAIL_VERIFICATION && !v.SMTP_HOST) fail('REQUIRE_EMAIL_VERIFICATION needs SMTP settings');
  if (['staging', 'production'].includes(v.APP_ENV)) {
    if (/change|replace|example/i.test(v.JWT_ACCESS_SECRET)) fail('JWT_ACCESS_SECRET is still a placeholder');
    if (!v.CLIENT_URL.startsWith('https://')) fail('CLIENT_URL must be https outside development');
  }
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.') || 'config'}: ${i.message}`);
  // Names and reasons only. Never print the values.
  throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}

const e = parsed.data;
export const env = Object.freeze({
  ...e,
  isDeployed: ['staging', 'production'].includes(e.APP_ENV),
  corsOrigins: e.CORS_ORIGINS.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
  emailConfigured: Boolean(e.SMTP_HOST && e.EMAIL_FROM),
  paymentsConfigured: Boolean(e.RAZORPAY_KEY_ID),
  paymentMode: !e.RAZORPAY_KEY_ID ? 'none' : e.RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'live' : 'test',
  cloudinaryConfigured: Boolean(e.CLOUDINARY_CLOUD_NAME && e.CLOUDINARY_API_KEY && e.CLOUDINARY_API_SECRET),
});
