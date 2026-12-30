import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.APP_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  base: { app: 'frigga-aqua', env: env.APP_ENV },
  redact: {
    paths: [
      'req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]',
      '*.password', '*.passwordHash', '*.token', '*.phone', '*.email', '*.signature',
    ],
    censor: '[masked]',
  },
});
