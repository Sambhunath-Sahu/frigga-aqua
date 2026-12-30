// Fills a LOCAL database with labelled demo suppliers. For a public demo site, use DEMO_MODE instead.
import mongoose from 'mongoose';
import { connectDb, syncIndexes } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { seedIndia } from '../src/demo/india.js';
import { seedDemo } from '../src/demo/seed.js';

const host = env.MONGODB_URI.replace(/^mongodb(\+srv)?:\/\/([^@/]*@)?/, '').split('/')[0];
if (env.isDeployed || !host.split(',').every((h) => /^(localhost|127\.0\.0\.1)(:|$)/.test(h))) {
  console.error('Refused: this script only seeds a local development database.');
  process.exit(1);
}
await connectDb(env.MONGODB_URI);
await syncIndexes();
const fresh = await seedDemo();
const cities = await seedIndia();
console.log(fresh || cities ? `Demo data created, ${cities} cities added. Password for every demo account: DemoPass123` : 'Demo data is already there.');
await mongoose.disconnect();
