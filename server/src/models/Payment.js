import mongoose from 'mongoose';
import { paise, ref } from './shared.js';

const schema = new mongoose.Schema({
  kind: { type: String, enum: ['order', 'booking'], required: true },
  target: { type: mongoose.Schema.Types.ObjectId, required: true },
  targetNumber: String,
  customer: ref('User', { required: true }),
  supplier: ref('Supplier', { required: true }),
  amountPaise: paise({ required: true }),
  method: { type: String, enum: ['online', 'cod'], required: true },
  // Taken from the key prefix, so a test payment can never be reported as real money.
  mode: { type: String, enum: ['test', 'live', 'none'], required: true },
  status: {
    type: String,
    enum: ['created', 'paid', 'expired', 'cod_due', 'cod_collected', 'cod_cancelled', 'refund_pending', 'refunded', 'refund_failed'],
    required: true,
  },
  gatewayOrderId: String,
  gatewayPaymentId: String,
  paidAt: Date,
  failures: [{ _id: false, at: { type: Date, default: Date.now }, paymentId: String, reason: String }],
  refund: { id: String, reason: String, requestedAt: Date, completedAt: Date, error: String },
}, { timestamps: true });

const whenString = (field) => ({ unique: true, partialFilterExpression: { [field]: { $type: 'string' } } });
schema.index({ target: 1 }, { unique: true });
schema.index({ gatewayOrderId: 1 }, whenString('gatewayOrderId'));
schema.index({ gatewayPaymentId: 1 }, whenString('gatewayPaymentId'));
schema.index({ status: 1, createdAt: -1 });

export default mongoose.model('Payment', schema);
