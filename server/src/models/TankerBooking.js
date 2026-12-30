import mongoose from 'mongoose';
import { WATER_USAGES } from '../constants.js';
import { addFulfilmentIndexes, fulfilmentFields, paise, ref } from './shared.js';

const schema = new mongoose.Schema({
  ...fulfilmentFields,
  tanker: ref('Tanker', { required: true }),
  registrationNumber: String,
  capacityLitres: { type: Number, required: true },
  usage: { type: String, enum: WATER_USAGES, required: true },
  deliveryType: { type: String, enum: ['immediate', 'scheduled'], required: true },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  waterSource: String,
  waterSourceDetails: String,
  // Frozen at booking time: was the potable claim verified when the customer booked?
  potableVerified: { type: Boolean, required: true },
  nonPotableAcknowledged: { type: Boolean, default: false },
  basePricePaise: paise({ required: true }),
  distancePricePaise: paise({ default: 0 }),
}, { timestamps: true });

addFulfilmentIndexes(schema);
schema.index({ tanker: 1, startsAt: 1 });
export default mongoose.model('TankerBooking', schema);
