import mongoose from 'mongoose';
import { PRODUCT_SIZES } from '../constants.js';
import { paise, ref } from './shared.js';

const schema = new mongoose.Schema({
  supplier: ref('Supplier', { required: true }),
  name: { type: String, required: true, trim: true },
  brand: { type: String, trim: true },
  description: { type: String, trim: true },
  size: { type: String, enum: PRODUCT_SIZES, required: true },
  pricePaise: paise({ required: true, min: 100 }),
  stock: { type: Number, min: 0, required: true, validate: Number.isInteger },
  minOrderQty: { type: Number, min: 1, default: 1 },
  imageUrl: String,
  available: { type: Boolean, default: true },
  soldCount: { type: Number, default: 0 },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ supplier: 1, deletedAt: 1, available: 1 });
schema.index({ size: 1, pricePaise: 1 });

export default mongoose.model('Product', schema);
