import mongoose from 'mongoose';
import { ref } from './shared.js';

/**
 * One document per tanker per 30-minute bucket it is reserved for.
 *
 * MongoDB has no "no overlapping ranges" constraint, so a booking is split into fixed buckets and the
 * unique index below does the work. Two overlapping bookings always share at least one bucket, so the
 * second insert fails inside the database however many API servers are running.
 */
const schema = new mongoose.Schema({
  tanker: ref('Tanker', { required: true }),
  bucket: { type: Date, required: true },
  booking: ref('TankerBooking', { required: true }),
});

schema.index({ tanker: 1, bucket: 1 }, { unique: true });
schema.index({ booking: 1 });

export default mongoose.model('TankerSlot', schema);
