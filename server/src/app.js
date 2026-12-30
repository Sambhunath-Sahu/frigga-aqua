import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import crypto from 'node:crypto';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { apiLimiter, errorHandler, notFoundHandler, rejectOperators } from './middleware/index.js';
import { api } from './routes/index.js';
import { handleWebhook } from './services/payment.service.js';
import { webhookSignatureValid } from './services/razorpay.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.corsOrigins, credentials: true }));
  app.use(pinoHttp({
    logger,
    genReqId: (req, res) => { const id = crypto.randomUUID(); res.setHeader('X-Request-Id', id); return id; },
    serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url.split('?')[0], ip: r.raw?.ip, headers: { 'user-agent': r.headers['user-agent'] } }), res: (r) => ({ statusCode: r.statusCode }) },
    autoLogging: { ignore: (req) => req.url === '/api/health' },
  }));

  // Registered before express.json(): the signature covers the exact bytes Razorpay sent.
  app.post('/api/webhooks/razorpay', express.raw({ type: '*/*', limit: '500kb' }), async (req, res) => {
    if (!env.paymentsConfigured || !env.RAZORPAY_WEBHOOK_SECRET || !webhookSignatureValid(req.body, req.get('X-Razorpay-Signature'))) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_SIGNATURE', message: 'Invalid signature' } });
    }
    // An error here returns a 5xx on purpose: Razorpay retries, and the handler is safe to repeat.
    await handleWebhook(JSON.parse(req.body.toString('utf8')));
    return res.json({ success: true });
  });

  app.use(express.json({ limit: '100kb' }), cookieParser(), rejectOperators);
  // Vercel's CDN caches proxied responses unless told not to. One customer's cart must never reach another,
  // so nothing is cacheable unless a handler opts in (only public images do).
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, apiLimiter, api);
  app.get('/', (req, res) => res.json({ success: true, data: { name: 'Frigga Aqua API', health: '/api/health' } }));
  app.use(notFoundHandler, errorHandler);
  return app;
}
