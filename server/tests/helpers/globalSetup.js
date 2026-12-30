import { MongoMemoryReplSet } from 'mongodb-memory-server';

export default async function globalSetup() {
  // A real mongod running as a replica set, so transactions, unique indexes and $geoNear are all real.
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  globalThis.__REPLSET__ = replSet;
  Object.assign(process.env, {
    APP_ENV: 'test', LOG_LEVEL: process.env.LOG_LEVEL ?? 'silent', MONGODB_URI: replSet.getUri(), JWT_ACCESS_SECRET: 'unit-test-secret-unit-test-secret-1234',
    RATE_LIMIT_ENABLED: 'false', PLATFORM_COMMISSION_PERCENT: '10', CLIENT_URL: 'http://client.test', CORS_ORIGINS: 'http://client.test',
    RAZORPAY_KEY_ID: 'rzp_test_fakekey', RAZORPAY_KEY_SECRET: 'fake_key_secret_for_tests', RAZORPAY_WEBHOOK_SECRET: 'fake_webhook_secret_for_tests',
    SMTP_HOST: 'smtp.test', EMAIL_FROM: 'Frigga Aqua <no-reply@example.test>',
  });
}
