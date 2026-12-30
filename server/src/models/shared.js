import mongoose from 'mongoose';
import { DOCUMENT_TYPES, ORDER_STATUS } from '../constants.js';
import { STATE_NAMES } from '../geography.js';

const { Schema } = mongoose;
export const ref = (model, extra = {}) => ({ type: Schema.Types.ObjectId, ref: model, ...extra });
const paise = (extra = {}) => ({
  type: Number, min: 0, validate: { validator: (v) => v === null || Number.isInteger(v), message: 'Amounts are whole paise' }, ...extra,
});
export { paise };

export const pointSchema = new Schema({
  type: { type: String, enum: ['Point'], default: 'Point' },
  coordinates: {
    type: [Number],
    required: true,
    validate: {
      validator: ([lng, lat]) => Math.abs(lng) <= 180 && Math.abs(lat) <= 90,
      message: 'Coordinates must be [longitude, latitude]',
    },
  },
}, { _id: false });

// City and state are optional here only because records made before the India-wide launch have neither. The API requires them.
export const placeFields = {
  locality: { type: String, required: true, trim: true },
  city: { type: String, trim: true },
  state: { type: String, enum: STATE_NAMES },
};

export const addressFields = {
  line1: { type: String, required: true, trim: true },
  line2: { type: String, trim: true },
  landmark: { type: String, trim: true },
  ...placeFields,
  pincode: { type: String, required: true, match: /^\d{6}$/ },
  location: { type: pointSchema, required: true },
};

export const documentSchema = new Schema({
  type: { type: String, enum: Object.keys(DOCUMENT_TYPES), required: true },
  file: ref('FileAsset', { required: true }),
  number: { type: String, trim: true },
  expiresAt: Date,
  status: { type: String, enum: ['submitted', 'verified', 'rejected'], default: 'submitted' },
  reviewNote: String,
  reviewedBy: ref('User'),
  reviewedAt: Date,
}, { timestamps: true });

/** Everything a water order and a tanker booking have in common. */
export const fulfilmentFields = {
  number: { type: String, required: true, unique: true },
  customer: ref('User', { required: true }),
  supplier: ref('Supplier', { required: true }),
  status: { type: String, enum: Object.values(ORDER_STATUS), required: true },
  history: [{
    _id: false,
    status: String,
    at: { type: Date, default: Date.now },
    by: { type: String, enum: ['customer', 'supplier', 'admin', 'system'] },
    note: String,
  }],
  address: { type: new Schema({ ...addressFields, contactName: String, contactPhone: String }, { _id: false }), required: true },
  distanceKm: Number,
  eta: { minMinutes: Number, maxMinutes: Number },
  totalPaise: paise({ required: true }),
  commissionPaise: paise({ default: 0 }),
  paymentMethod: { type: String, enum: ['online', 'cod'], required: true },
  payment: ref('Payment'),
  paymentExpiresAt: Date,
  driver: { name: String, phone: String },
  // Latest position only, never a trail. Removed when the delivery ends.
  liveLocation: { type: new Schema({ point: { type: pointSchema, required: true }, accuracyM: Number, at: Date }, { _id: false }), default: undefined },
  closeReason: String,
  deliveredAt: Date,
  customerConfirmedAt: Date,
  refundedAt: { type: Date, default: null },
  reviewed: { type: Boolean, default: false },
  idempotencyKey: String,
};

export function addFulfilmentIndexes(schema) {
  schema.index({ customer: 1, createdAt: -1 });
  schema.index({ supplier: 1, status: 1, createdAt: -1 });
  schema.index({ status: 1, createdAt: -1 });
  schema.index({ status: 1, paymentExpiresAt: 1 });
  // A retried "place order" request can never create a second order.
  schema.index(
    { customer: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
  );
}
