import mongoose from 'mongoose';
import { documentSchema, paise, placeFields, pointSchema, ref } from './shared.js';

const schema = new mongoose.Schema({
  owner: ref('User', { required: true, unique: true }),
  ownerName: { type: String, required: true, trim: true },
  businessName: { type: String, required: true, trim: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  address: { type: String, required: true, trim: true },
  ...placeFields,
  location: { type: pointSchema, required: true },
  businessType: { type: String, enum: ['individual', 'partnership', 'company', 'other'], required: true },
  services: {
    drinkingWater: { type: Boolean, default: false },
    tankerWater: { type: Boolean, default: false },
  },
  serviceRadiusKm: { type: Number, min: 1, max: 40, required: true },
  codSupported: { type: Boolean, default: true },
  upiId: { type: String, trim: true, lowercase: true }, // the supplier's own, for payment at the door
  acceptingOrders: { type: Boolean, default: true },
  prepMinutes: { type: Number, min: 5, max: 240, default: 20 },
  deliveryFeePaise: paise({ default: 0 }),
  freeDeliveryAbovePaise: paise({ default: null }),
  drivers: [new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true },
    licenceNumber: { type: String, trim: true },
    active: { type: Boolean, default: true },
  })],
  documents: [documentSchema],
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'suspended'], default: 'pending' },
  statusReason: String,
  approvedAt: Date,
  // Earliest expiry among the verified required documents. Past this date the supplier drops out of
  // discovery without anyone having to remember to suspend them.
  complianceValidUntil: { type: Date, default: null },
  ratingAvg: { type: Number, default: 0 },
  ratingCount: { type: Number, default: 0 },
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });

schema.index({ location: '2dsphere' });
schema.index({ status: 1, createdAt: -1 });

export default mongoose.model('Supplier', schema);
