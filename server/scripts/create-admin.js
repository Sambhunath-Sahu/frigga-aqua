// Creates an admin. There is no public route that can do this.
// Usage: npm run create-admin            (asks for each value; the password is not shown)
import readline from 'node:readline/promises';
import { Writable } from 'node:stream';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/index.js';
import { hashPassword } from '../src/services/auth.service.js';
import { registerCustomer } from '../src/validators/index.js';

let muted = false;
const output = new Writable({ write(chunk, enc, cb) { if (!muted) process.stdout.write(chunk, enc); cb(); } });
const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
const ask = async (label, envName, secret = false) => {
  if (process.env[envName]) return process.env[envName];
  const answer = rl.question(`${label}: `);
  muted = secret;
  const value = await answer;
  if (secret) { muted = false; process.stdout.write('\n'); }
  return value;
};

const input = {
  name: await ask('Name', 'ADMIN_NAME'), email: await ask('Email', 'ADMIN_EMAIL'),
  phone: await ask('Mobile number', 'ADMIN_PHONE'), password: await ask('Password', 'ADMIN_PASSWORD', true),
};
rl.close();
const parsed = registerCustomer.body.safeParse(input);
if (!parsed.success || input.password.length < 12) {
  console.error(parsed.success ? 'Admin passwords must be at least 12 characters.' : parsed.error.issues.map((i) => i.message).join('\n'));
  process.exit(1);
}
await connectDb(env.MONGODB_URI);
const { name, email, phone, password } = parsed.data;
if (await User.exists({ $or: [{ email }, { phone }] })) {
  console.error('An account with that email or mobile number already exists.');
  process.exitCode = 1;
} else {
  await User.create({ name, email, phone, role: 'admin', emailVerifiedAt: new Date(), passwordHash: await hashPassword(password) });
  console.log(`Admin created on database "${mongoose.connection.name}" (${env.APP_ENV}).`);
}
await mongoose.disconnect();
