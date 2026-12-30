// Starts everything the browser tests need: a real MongoDB replica set, the real API, the built
// frontend, and local stand-ins for Razorpay and the geocoder. Nothing here touches a real account.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { startFakeGeocoder, startFakeRazorpay, FAKE } from '../server/tests/helpers/fakes.js';

const root = path.resolve(import.meta.dirname, '..');
const { MongoMemoryReplSet } = createRequire(path.join(root, 'server/package.json'))('mongodb-memory-server');

const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const gateway = await startFakeRazorpay(5901);
await startFakeGeocoder(5902);
const uri = new URL(mongo.getUri());
uri.pathname = '/e2e';
const env = {
  ...process.env, APP_ENV: 'test', PORT: '5900', LOG_LEVEL: 'warn', MONGODB_URI: uri.toString(), CLIENT_URL: 'http://localhost:5173', CORS_ORIGINS: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'e2e-only-secret-e2e-only-secret-123456', RATE_LIMIT_ENABLED: 'false', PLATFORM_COMMISSION_PERCENT: '5',
  RAZORPAY_API_BASE: gateway.url, RAZORPAY_KEY_ID: FAKE.keyId, RAZORPAY_KEY_SECRET: FAKE.keySecret, RAZORPAY_WEBHOOK_SECRET: FAKE.webhookSecret, GEOCODER_URL: 'http://127.0.0.1:5902',
  ADMIN_NAME: 'E2E Admin', ADMIN_EMAIL: 'admin@e2e.test', ADMIN_PHONE: '9000000009', ADMIN_PASSWORD: 'AdminPassw0rd1', API_PROXY: 'http://127.0.0.1:5900',
};
const run = (cmd, args, cwd) => spawn(cmd, args, { cwd: path.join(root, cwd), env, stdio: ['ignore', 'inherit', 'inherit'] });
await new Promise((r) => { run('node', ['scripts/create-admin.js'], 'server').on('exit', r); });
const children = [run('node', ['src/server.js'], 'server'), run('node', ['node_modules/vite/bin/vite.js', 'preview'], 'client')];
const stop = async () => { children.forEach((c) => c.kill()); await mongo.stop(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
