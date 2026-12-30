import mongoose from 'mongoose';
import { ref } from './shared.js';

const { Schema, model } = mongoose;
const kind = { type: String, enum: ['order', 'booking'], required: true };

const reviewSchema = new Schema({
  customer: ref('User', { required: true }),
  supplier: ref('Supplier', { required: true }),
  kind,
  target: { type: Schema.Types.ObjectId, required: true },
  rating: { type: Number, min: 1, max: 5, required: true },
  comment: { type: String, trim: true, maxlength: 1000 },
  isDemo: Boolean, // sample text written for the demo, and labelled so on screen
}, { timestamps: true });
reviewSchema.index({ target: 1 }, { unique: true });
reviewSchema.index({ supplier: 1, createdAt: -1 });
export const Review = model('Review', reviewSchema);

const complaintSchema = new Schema({
  number: { type: String, required: true, unique: true },
  customer: ref('User', { required: true }),
  supplier: ref('Supplier', { required: true }),
  kind,
  target: { type: Schema.Types.ObjectId, required: true },
  targetNumber: String,
  category: {
    type: String,
    enum: ['water_quality', 'late_delivery', 'not_delivered', 'short_quantity', 'overcharged', 'behaviour', 'payment', 'other'],
    required: true,
  },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  status: { type: String, enum: ['open', 'in_review', 'resolved', 'dismissed'], default: 'open' },
  supplierResponse: { type: String, maxlength: 2000 },
  resolution: String,
  handledBy: ref('User'),
}, { timestamps: true });
complaintSchema.index({ status: 1, createdAt: -1 });
complaintSchema.index({ supplier: 1, createdAt: -1 });
complaintSchema.index({ customer: 1, createdAt: -1 });
export const Complaint = model('Complaint', complaintSchema);

const notificationSchema = new Schema({
  user: ref('User', { required: true }),
  type: { type: String, required: true },
  title: { type: String, required: true },
  body: String,
  link: String,
  readAt: { type: Date, default: null },
  email: {
    // "accepted" means the mail provider took the message. It is not proof of delivery.
    status: { type: String, enum: ['not_requested', 'not_configured', 'queued', 'accepted', 'failed'], default: 'not_requested' },
    error: String,
    at: Date,
  },
}, { timestamps: true });
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86400 });
export const Notification = model('Notification', notificationSchema);

export const Cart = model('Cart', new Schema({
  customer: ref('User', { required: true, unique: true }),
  supplier: ref('Supplier', { default: null }),
  items: [{ _id: false, product: ref('Product', { required: true }), quantity: { type: Number, min: 1, required: true } }],
}, { timestamps: true }));

const refreshSchema = new Schema({
  user: ref('User', { required: true }),
  tokenHash: { type: String, required: true, unique: true },
  family: { type: String, required: true, index: true },
  usedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
});
refreshSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshSchema.index({ user: 1 });
export const RefreshToken = model('RefreshToken', refreshSchema);

export const FileAsset = model('FileAsset', new Schema({
  owner: ref('User', { required: true, index: true }),
  visibility: { type: String, enum: ['private', 'public'], required: true },
  storage: { type: String, enum: ['cloudinary', 'database', 'disk'], required: true },
  key: { type: String, required: true },
  format: String,
  mimeType: String,
  sizeBytes: Number,
  originalName: String,
}, { timestamps: true }));

/** File contents, kept apart from FileAsset so that listing files never loads them. */
export const FileBlob = model('FileBlob', new Schema({
  key: { type: String, required: true, unique: true },
  owner: ref('User', { required: true, index: true }),
  data: { type: Buffer, required: true },
}));

const auditSchema = new Schema({
  actor: ref('User', { required: true }),
  action: { type: String, required: true },
  targetType: String,
  target: Schema.Types.ObjectId,
  details: Schema.Types.Mixed,
}, { timestamps: { createdAt: true, updatedAt: false } });
auditSchema.index({ createdAt: -1 });
export const AuditLog = model('AuditLog', auditSchema);

const geoCacheSchema = new Schema({
  query: { type: String, required: true, unique: true },
  results: Schema.Types.Mixed,
  createdAt: { type: Date, default: Date.now, expires: 30 * 86400 },
});
export const GeoCache = model('GeoCache', geoCacheSchema);
