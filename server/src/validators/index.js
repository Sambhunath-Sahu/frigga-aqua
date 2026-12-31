import { z } from 'zod';
import {
  DOCUMENT_TYPES, ORDER_STATUS, PRODUCT_SIZES, TANKER_CAPACITIES, WATER_SOURCES, WATER_USAGES,
} from '../constants.js';
import { STATE_NAMES } from '../geography.js';
import { inOperatingArea } from '../utils/geo.js';

const text = (max, min = 1) => z.string().trim().min(min).max(max);
const optText = (max) => z.string().trim().max(max).optional();
export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier');
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')).pipe(z.string().max(200));
const phone = z.string().transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number')).transform((v) => `+91${v}`);
// bcrypt only reads the first 72 bytes, so longer passwords are refused rather than silently cut.
const password = z.string().min(8, 'Password must be at least 8 characters')
  .refine((v) => /[a-z]/i.test(v) && /\d/.test(v), 'Password needs at least one letter and one number')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Password is too long');
const paise = z.number().int().min(0).max(100_000_000);
const coord = { lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) };
const inArea = (schema) => schema.refine(inOperatingArea, { message: 'We only deliver within India', path: ['lat'] });
const place = { locality: text(80, 2), city: text(80, 2), state: z.enum(STATE_NAMES, 'Choose a state or union territory') };
const queryBool = z.enum(['true', 'false']).transform((v) => v === 'true').optional();
export const kind = z.enum(['order', 'booking']);
const pageFields = { page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };

export const idParam = { params: z.object({ id: objectId }) };
export const kindIdParam = { params: z.object({ kind, id: objectId }) };
export const listQuery = (extra = {}) => ({ query: z.object({ ...pageFields, ...extra }) });

/* Auth */
export const registerCustomer = { body: z.object({ name: text(80, 2), email, phone, password }) };
const supplierBusiness = {
  businessName: text(120, 2), address: text(300, 5), ...place,
  businessType: z.enum(['individual', 'partnership', 'company', 'other']),
  services: z.object({ drinkingWater: z.boolean().default(false), tankerWater: z.boolean().default(false) })
    .refine((s) => s.drinkingWater || s.tankerWater, 'Choose at least one service'),
  serviceRadiusKm: z.number().min(1).max(40),
};
export const registerSupplier = { body: inArea(z.object({ ownerName: text(80, 2), email, phone, password, ...supplierBusiness, ...coord })) };
export const login = { body: z.object({ email, password: z.string().min(1).max(200) }) };
export const demoLogin = { body: z.object({ role: z.enum(['customer', 'supplier', 'admin']) }) };
export const emailOnly = { body: z.object({ email }) };
export const tokenOnly = { body: z.object({ token: text(200) }) };
export const resetPassword = { body: z.object({ token: text(200), password }) };
export const changePassword = { body: z.object({ currentPassword: z.string().min(1).max(200), newPassword: password }) };

/* Customer */
export const updateProfile = { body: z.object({ name: text(80, 2), phone }) };
export const address = {
  body: inArea(z.object({
    label: text(30).default('Home'), line1: text(200, 3), line2: optText(200), landmark: optText(200), ...place,
    pincode: z.string().regex(/^\d{6}$/, 'Enter a 6-digit PIN code'), isDefault: z.boolean().default(false), ...coord,
  })),
};
export const cartItem = { body: z.object({ productId: objectId, quantity: z.number().int().min(0).max(5000), replaceCart: z.boolean().default(false) }) };

/* Discovery */
export const productSearch = {
  query: inArea(z.object({
    ...pageFields, ...coord, size: z.enum(PRODUCT_SIZES).optional(), q: optText(60), supplier: objectId.optional(),
    minRating: z.coerce.number().min(1).max(5).optional(),
    sort: z.enum(['popular', 'rating', 'price', 'price_desc', 'distance', 'newest']).default('popular'),
  })),
};
export const supplierSearch = { query: inArea(z.object({ ...coord, service: z.enum(['drinkingWater', 'tankerWater']).optional() })) };
export const tankerSearch = {
  query: inArea(z.object({
    ...coord, capacity: z.coerce.number().refine((v) => TANKER_CAPACITIES.includes(v), 'Unknown capacity').optional(),
    usage: z.enum(WATER_USAGES).optional(), startsAt: z.coerce.date().optional(), potableOnly: queryBool, sort: z.enum(['price', 'rating', 'distance']).default('price'),
  })),
};
export const geoSearch = { query: z.object({ q: text(150, 3) }) };

/* Orders */
const idempotencyKey = z.string().min(16).max(64);
const paymentMethod = z.enum(['online', 'cod']);
export const placeOrder = { body: z.object({ addressId: objectId, paymentMethod, expectedTotalPaise: paise, idempotencyKey }) };
export const placeBooking = {
  body: z.object({
    tankerId: objectId, addressId: objectId, usage: z.enum(WATER_USAGES), startsAt: z.coerce.date().optional(),
    paymentMethod, expectedTotalPaise: paise, acknowledgeNonPotable: z.boolean().default(false), idempotencyKey,
  }),
};
export const cancel = { ...kindIdParam, body: z.object({ reason: optText(300) }) };
export const review = { ...kindIdParam, body: z.object({ rating: z.number().int().min(1).max(5), comment: optText(1000) }) };
export const complaint = {
  ...kindIdParam,
  body: z.object({
    category: z.enum(['water_quality', 'late_delivery', 'not_delivered', 'short_quantity', 'overcharged', 'behaviour', 'payment', 'other']),
    description: text(2000, 10),
  }),
};
export const verifyPayment = { body: z.object({ gatewayOrderId: text(60), gatewayPaymentId: text(60), signature: text(200) }) };
export const paymentFailure = { body: z.object({ gatewayOrderId: text(60), gatewayPaymentId: optText(60), reason: optText(300) }) };

/* Live tracking and assistant */
const token = z.string().regex(/^(order|booking)\.[a-f\d]{24}\.[a-f\d]{40}$/, 'This link is not valid');
export const trackParam = { params: z.object({ token }) };
export const trackUpdate = { ...trackParam, body: z.object({ ...coord, accuracyM: z.number().min(0).max(100_000).optional() }) };
export const assistant = { body: z.object({ message: text(500), lat: coord.lat.optional(), lng: coord.lng.optional() }) };

/* Supplier */
export const supplierProfile = {
  body: z.object({
    businessName: text(120, 2), address: text(300, 5), ...place, ...coord,
    serviceRadiusKm: z.number().min(1).max(40), services: supplierBusiness.services, codSupported: z.boolean(), acceptingOrders: z.boolean(),
    upiId: z.union([z.literal(''), z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,63}$/, 'Enter a UPI ID like name@bank')]),
    prepMinutes: z.number().int().min(5).max(240), deliveryFeePaise: paise, freeDeliveryAbovePaise: paise.nullable(),
  }).partial().refine((b) => (b.lat === undefined) === (b.lng === undefined), 'Send both latitude and longitude')
    .refine((b) => b.lat === undefined || inOperatingArea(b), 'We only deliver within India'),
};
export const document = {
  body: z.object({
    type: z.enum(Object.keys(DOCUMENT_TYPES)), number: optText(60),
    expiresAt: z.preprocess((v) => v || undefined, z.coerce.date().refine((d) => d > new Date(), 'This document has already expired').optional()),
  }),
};
export const driver = { body: z.object({ name: text(80, 2), phone, licenceNumber: optText(30), active: z.boolean().default(true) }) };
const productFields = z.object({
  name: text(120, 2), brand: optText(60), description: optText(1000), size: z.enum(PRODUCT_SIZES), pricePaise: paise.min(100),
  stock: z.number().int().min(0).max(1_000_000), minOrderQty: z.number().int().min(1).max(5000), available: z.boolean(),
  imageUrl: z.union([z.url({ protocol: /^https$/ }), z.string().regex(/^\/api\/files\/public\/[a-f\d]{24}$/)]).optional(),
});
export const productCreate = { body: productFields.partial({ minOrderQty: true, available: true }) };
export const productUpdate = { ...idParam, body: productFields.partial() };
const hours = z.object({ from: z.number().int().min(0).max(23), to: z.number().int().min(1).max(24) }).refine((h) => h.to > h.from, 'Closing hour must be after opening hour');
const tankerFields = z.object({
  registrationNumber: z.string().transform((v) => v.toUpperCase().replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/, 'Enter a valid vehicle number, for example KA01AB1234')),
  capacityLitres: z.number().refine((v) => TANKER_CAPACITIES.includes(v), 'Unknown capacity'),
  waterSource: z.enum(WATER_SOURCES), waterSourceDetails: text(500, 5), declaredPotable: z.boolean(),
  usages: z.array(z.enum(WATER_USAGES)).min(1), basePricePaise: paise.min(100), includedKm: z.number().min(0).max(40), perKmPaise: paise,
  serviceRadiusKm: z.number().min(1).max(40), tripMinutes: z.number().int().min(30).max(480), hours, available: z.boolean(),
  defaultDriver: objectId.optional(),
});
export const tankerCreate = {
  body: tankerFields.partial({ declaredPotable: true, includedKm: true, perKmPaise: true, tripMinutes: true, hours: true, available: true, defaultDriver: true }),
};
export const tankerUpdate = { ...idParam, body: tankerFields.partial() };
export const statusChange = {
  ...kindIdParam, body: z.object({ status: z.enum(Object.values(ORDER_STATUS)), driverId: objectId.optional(), reason: optText(300) }),
};
export const complaintResponse = { ...idParam, body: z.object({ supplierResponse: text(2000, 5) }) };

/* Admin */
export const setActive = { ...idParam, body: z.object({ isActive: z.boolean() }) };
export const supplierDecision = {
  ...idParam,
  body: z.object({ status: z.enum(['approved', 'rejected', 'suspended']), reason: optText(500) })
    .refine((b) => b.status === 'approved' || b.reason, 'Give a reason'),
};
export const documentReview = {
  params: z.object({ id: objectId, docId: objectId }),
  body: z.object({ status: z.enum(['verified', 'rejected']), note: optText(500) }).refine((b) => b.status === 'verified' || b.note, 'Give a reason'),
};
export const tankerDecision = {
  ...idParam,
  body: z.object({ status: z.enum(['verified', 'rejected']), reason: optText(500) }).refine((b) => b.status === 'verified' || b.reason, 'Give a reason'),
};
export const potabilityDecision = { ...idParam, body: z.object({ potable: z.boolean() }) };
export const complaintUpdate = {
  ...idParam,
  body: z.object({ status: z.enum(['in_review', 'resolved', 'dismissed']), resolution: optText(2000) })
    .refine((b) => b.status === 'in_review' || b.resolution, 'Describe the outcome'),
};
