import mongoose from 'mongoose';
import { addressFields } from './shared.js';

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true, unique: true, match: /^\+91[6-9]\d{9}$/ },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['customer', 'supplier', 'admin'], required: true },
  isActive: { type: Boolean, default: true },
  emailVerifiedAt: Date,
  // Raised on password change or deactivation, which invalidates every access token already issued.
  tokenVersion: { type: Number, default: 0 },
  verifyTokenHash: { type: String, select: false },
  verifyTokenExpires: { type: Date, select: false },
  resetTokenHash: { type: String, select: false },
  resetTokenExpires: { type: Date, select: false },
  addresses: [new mongoose.Schema({
    ...addressFields,
    label: { type: String, default: 'Home', trim: true },
    isDefault: { type: Boolean, default: false },
  })],
}, { timestamps: true });

schema.index({ role: 1, createdAt: -1 });

schema.methods.toPublic = function toPublic() {
  const { _id, name, email, phone, role, emailVerifiedAt, addresses } = this;
  return { _id, name, email, phone, role, emailVerified: Boolean(emailVerifiedAt), addresses };
};

export default mongoose.model('User', schema);
