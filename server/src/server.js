import http from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDb, syncIndexes } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { attachSocket, closeSocket } from './realtime/socket.js';
import { seedIndia } from './demo/india.js';
import { seedDemo, syncDemoPassword } from './demo/seed.js';
import { ensureFirstAdmin } from './services/firstAdmin.js';
import { expireUnpaid } from './services/fulfilment.service.js';
import { flushEmails } from './services/notification.service.js';

process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled rejection'));
process.on('uncaughtException', (err) => { logger.fatal({ err }, 'Uncaught exception'); process.exit(1); });

await connectDb(env.MONGODB_URI);
await syncIndexes(); // Only adds missing indexes. It never drops anything.

if (env.DEMO_MODE) {
  await seedDemo();
  await syncDemoPassword();
} else await ensureFirstAdmin();

const server = http.createServer(createApp());
attachSocket(server);
server.listen(env.PORT, '0.0.0.0', () => logger.info({
  port: env.PORT, payments: env.paymentMode, email: env.emailConfigured, storage: env.cloudinaryConfigured ? 'cloudinary' : 'database',
}, 'Frigga Aqua API listening'));

// Runs behind the live site, so visitors never wait for it.
if (env.DEMO_MODE) seedIndia().catch((err) => logger.error({ err }, 'India demo data stopped. It carries on at the next start.'));

let sweeping = false;
const sweep = setInterval(async () => {
  if (sweeping) return;
  sweeping = true;
  try {
    const n = await expireUnpaid();
    if (n) logger.info({ n }, 'Closed unpaid orders');
  } catch (err) {
    logger.error({ err }, 'Unpaid order sweep failed');
  } finally {
    sweeping = false;
  }
}, 60_000);

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down');
  setTimeout(() => process.exit(1), 10_000).unref();
  clearInterval(sweep);
  await closeSocket(); // also closes the HTTP server
  await flushEmails();
  await mongoose.disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
