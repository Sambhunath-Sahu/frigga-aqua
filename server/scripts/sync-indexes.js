import mongoose from 'mongoose';
import { connectDb, syncIndexes } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import '../src/models/index.js';

await connectDb(env.MONGODB_URI);
await syncIndexes();
console.log('Indexes are in place.');
await mongoose.disconnect();
