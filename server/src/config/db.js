import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

mongoose.set('strictQuery', true);

export async function connectDb(uri) {
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: false, ...(env.MONGODB_DB && { dbName: env.MONGODB_DB }) });
  // Orders and bookings depend on transactions, so refuse to start on a standalone server.
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') {
    throw new Error('MongoDB must be a replica set (Atlas always is). See README for local setup.');
  }
  logger.info('MongoDB connected');
}

export async function syncIndexes() {
  for (const model of Object.values(mongoose.models)) await model.createIndexes();
}

export async function pingDb() {
  if (mongoose.connection.readyState !== 1) return false;
  try {
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
}

/** Runs fn in a transaction. The driver retries it on transient write conflicts, so fn must be repeatable. */
export function inTransaction(fn) {
  return mongoose.connection.transaction(fn);
}
