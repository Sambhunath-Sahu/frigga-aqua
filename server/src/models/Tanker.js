import mongoose from 'mongoose';
import { TANKER_CAPACITIES, WATER_SOURCES, WATER_USAGES } from '../constants.js';
import { documentSchema, paise, ref } from './shared.js';

const schema = new mongoose.Schema({
  supplier: ref('Supplier', { required: true }),
  registrationNumber: { type: String, required: true, unique: true, uppercase: true, match: /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/ },
  capacityLitres: { type: Number, enum: TANKER_CAPACITIES, required: true },
  waterSource: { type: String, enum: WATER_SOURCES, required: true },
  waterSourceDetails: { type: String, required: true, trim: true },
  // What the supplier says. Never shown to customers as fact.
  declaredPotable: { type: Boolean, default: false },
  // What an admin confirmed against a water quality report, valid until this date.
  potableVerifiedUntil: { type: Date, default: null },
  usages: { type: [{ type: String, enum: WATER_USAGES }], validate: (v) => v.length > 0 },
  basePricePaise: paise({ required: true, min: 100 }),
  includedKm: { type: Number, min: 0, default: 5 },
  perKmPaise: paise({ default: 0 }),
  serviceRadiusKm: { type: Number, min: 1, max: 40, required: true },
  tripMinutes: { type: Number, min: 30, max: 480, default: 120 },
  hours: {
    from: { type: Number, min: 0, max: 23, default: 6 },
    to: { type: Number, min: 1, max: 24, default: 22 },
  },
  defaultDriver: mongoose.Schema.Types.ObjectId,
  documents: [documentSchema],
  available: { type: Boolean, default: true },
  status: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
  statusReason: String,
  complianceValidUntil: { type: Date, default: null },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ supplier: 1, status: 1, available: 1, capacityLitres: 1 });

export default mongoose.model('Tanker', schema);
