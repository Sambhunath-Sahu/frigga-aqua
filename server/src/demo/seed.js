import bcrypt from 'bcrypt';
import { FileAsset, Product, Supplier, Tanker, User } from '../models/index.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { hashPassword } from '../services/auth.service.js';

const SUPPLIERS = [
  { name: 'Demo Supplier A', email: 'supplier@demo.local', phone: '9000000003', locality: 'HSR Layout', at: [12.915, 77.638], services: { drinkingWater: true, tankerWater: true }, factor: 1 },
  { name: 'Demo Supplier B', email: 'supplier2@demo.local', phone: '9000000004', locality: 'Koramangala', at: [12.935, 77.624], services: { drinkingWater: true, tankerWater: false }, factor: 1.1 },
  { name: 'Demo Supplier C', email: 'supplier3@demo.local', phone: '9000000005', locality: 'Bellandur', at: [12.926, 77.676], services: { drinkingWater: false, tankerWater: true }, factor: 0.95 },
];
const PRODUCTS = [['Water can', '20L', 7000, 60], ['Water bottle', '10L', 5500, 40], ['Water jar', '5L', 4000, 50], ['Water bottle', '2L', 2800, 80], ['Water bottle', '1L', 1900, 120], ['Water bottle', '500ml', 1000, 200], ['Office pack, 50 cans', 'BULK', 325000, 5]];
const TANKERS = [[5000, 90000, 'borewell', false], [12000, 170000, 'borewell', false], [10000, 190000, 'bwssb_supply', true]];

/** Makes every demo login use DEMO_PASSWORD, so changing it in the settings and restarting is enough. */
export async function syncDemoPassword(password = env.DEMO_PASSWORD) {
  const admin = await User.findOne({ email: 'admin@demo.local' }).select('+passwordHash');
  if (!password || !admin || await bcrypt.compare(password, admin.passwordHash)) return false;
  const passwordHash = await hashPassword(password);
  await User.updateMany({ email: /^(customer|supplier[23]?|(customer|vendor)\..+)@demo\.local$/ }, { passwordHash });
  await User.updateOne({ _id: admin._id }, { passwordHash }); // last, so an interrupted change runs again
  return true;
}

/** Adds demo accounts and suppliers once. Everything it creates is labelled "Demo data" on screen. */
export async function seedDemo() {
  if (env.APP_ENV === 'production') throw new Error('Demo data is not allowed in production');
  if (await User.exists({ email: 'admin@demo.local' })) return false;
  const passwordHash = await hashPassword(env.DEMO_PASSWORD ?? 'DemoPass123');
  const nextYear = new Date(Date.now() + 365 * 86400_000);
  const user = (name, email, phone, role, extra) => User.create({ name, email, phone: `+91${phone}`, role, passwordHash, emailVerifiedAt: new Date(), ...extra });
  const point = (lat, lng) => ({ type: 'Point', coordinates: [lng, lat] });

  await user('Demo Admin', 'admin@demo.local', '9000000001', 'admin');
  await user('Demo Customer', 'customer@demo.local', '9000000002', 'customer', {
    addresses: [{ label: 'Home', line1: 'Demo Apartment 12', locality: 'HSR Layout', pincode: '560102', location: point(12.9121, 77.6446), isDefault: true }],
  });

  for (const [i, s] of SUPPLIERS.entries()) {
    const owner = await user(`${s.name} Owner`, s.email, s.phone, 'supplier');
    const file = await FileAsset.create({ owner: owner._id, visibility: 'private', storage: 'disk', key: 'demo.pdf', format: 'pdf', mimeType: 'application/pdf', originalName: 'demo.pdf' });
    const doc = (type) => ({ type, file: file._id, number: 'DEMO', expiresAt: nextYear, status: 'verified', reviewNote: 'Demo data, not a real document' });
    const supplier = await Supplier.create({
      owner: owner._id, ownerName: owner.name, businessName: s.name, email: s.email, phone: owner.phone, address: 'Demo address', locality: s.locality, location: point(...s.at),
      businessType: 'individual', services: s.services, serviceRadiusKm: 12, deliveryFeePaise: 2000, freeDeliveryAbovePaise: 30000, isDemo: true, status: 'approved', approvedAt: new Date(),
      complianceValidUntil: nextYear, documents: ['identity_proof', 'business_registration', 'fssai_licence'].map(doc),
      drivers: [{ name: 'Demo Driver', phone: `+9190000001${i}0` }],
    });
    if (s.services.drinkingWater) {
      await Product.create(PRODUCTS.map(([name, size, price, stock]) => ({ supplier: supplier._id, name, size, brand: 'Demo', stock, pricePaise: Math.round((price * s.factor) / 100) * 100 })));
    }
    if (s.services.tankerWater) {
      for (const [j, [capacityLitres, price, waterSource, potable]] of TANKERS.entries()) {
        await Tanker.create({
          supplier: supplier._id, registrationNumber: `KA00DM${i}00${j}`, capacityLitres, waterSource, waterSourceDetails: 'Demo source',
          declaredPotable: potable, potableVerifiedUntil: potable ? nextYear : null, usages: ['domestic', 'bathing_washing', 'cleaning', 'gardening', 'toilet_flushing', 'construction', 'commercial'],
          basePricePaise: Math.round((price * s.factor) / 1000) * 1000, includedKm: 5, perKmPaise: 5000, serviceRadiusKm: 12, hours: { from: 0, to: 24 }, status: 'verified', complianceValidUntil: nextYear,
          documents: ['vehicle_rc', 'tanker_registration', ...(potable ? ['water_quality_report'] : [])].map(doc),
        });
      }
    }
  }
  logger.info('Demo data added');
  return true;
}
