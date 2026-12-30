export const LOCALITIES = [
  'Whitefield', 'Marathahalli', 'Electronic City', 'HSR Layout', 'Bellandur', 'Sarjapur Road',
  'Koramangala', 'Indiranagar', 'BTM Layout', 'Hebbal', 'Yelahanka', 'KR Puram',
];

// Operating area: a rectangle around Bengaluru. Coordinates outside it are rejected.
export const OPERATING_AREA = { minLat: 12.7, maxLat: 13.3, minLng: 77.3, maxLng: 77.95 };

export const PRODUCT_SIZES = ['20L', '10L', '5L', '2L', '1L', '500ml', 'BULK'];
export const TANKER_CAPACITIES = [1000, 2000, 5000, 10000, 12000, 20000];

// Drinking is deliberately absent: tanker water is never sold as drinking water on this platform.
export const WATER_USAGES = [
  'domestic', 'bathing_washing', 'cleaning', 'gardening', 'toilet_flushing', 'construction', 'commercial',
];
export const WATER_SOURCES = ['borewell', 'bwssb_supply', 'open_well', 'ro_plant', 'treated_wastewater', 'other'];

export const ORDER_STATUS = {
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  PREPARING: 'PREPARING',
  DRIVER_ASSIGNED: 'DRIVER_ASSIGNED',
  DISPATCHED: 'DISPATCHED',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  ARRIVED: 'ARRIVED',
  FILLING: 'FILLING',
  DELIVERED: 'DELIVERED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
};
const S = ORDER_STATUS;

const closeBeforeDispatch = { CANCELLED: ['customer', 'supplier', 'admin'] };
const closeByStaff = { CANCELLED: ['supplier', 'admin'] };

// The state machines. TRANSITIONS[kind][from][to] = roles allowed to make that move.
export const TRANSITIONS = {
  order: {
    [S.PAYMENT_PENDING]: { CANCELLED: ['customer', 'admin'] },
    [S.PENDING]: { ACCEPTED: ['supplier'], REJECTED: ['supplier'], CANCELLED: ['customer', 'admin'] },
    [S.ACCEPTED]: { PREPARING: ['supplier'], ...closeBeforeDispatch },
    [S.PREPARING]: { DRIVER_ASSIGNED: ['supplier'], ...closeByStaff },
    [S.DRIVER_ASSIGNED]: { OUT_FOR_DELIVERY: ['supplier'], ...closeByStaff },
    [S.OUT_FOR_DELIVERY]: { DELIVERED: ['supplier'], ...closeByStaff },
  },
  booking: {
    [S.PAYMENT_PENDING]: { CANCELLED: ['customer', 'admin'] },
    [S.PENDING]: { ACCEPTED: ['supplier'], REJECTED: ['supplier'], CANCELLED: ['customer', 'admin'] },
    [S.ACCEPTED]: { DRIVER_ASSIGNED: ['supplier'], ...closeBeforeDispatch },
    [S.DRIVER_ASSIGNED]: { DISPATCHED: ['supplier'], ...closeBeforeDispatch },
    [S.DISPATCHED]: { OUT_FOR_DELIVERY: ['supplier'], ...closeByStaff },
    [S.OUT_FOR_DELIVERY]: { ARRIVED: ['supplier'], ...closeByStaff },
    [S.ARRIVED]: { FILLING: ['supplier'], ...closeByStaff },
    [S.FILLING]: { DELIVERED: ['supplier'] },
  },
};

export const FAILED_STATUSES = [S.REJECTED, S.CANCELLED, S.EXPIRED];
export const CLOSED_STATUSES = [...FAILED_STATUSES, S.DELIVERED];
export const ACTIVE_STATUSES = [
  S.PENDING, S.ACCEPTED, S.PREPARING, S.DRIVER_ASSIGNED, S.DISPATCHED, S.OUT_FOR_DELIVERY, S.ARRIVED, S.FILLING,
];
// The customer's phone and full address are only shown to the supplier in these states.
export const CONTACT_VISIBLE_STATUSES = ACTIVE_STATUSES.filter((s) => s !== S.PENDING);

// The driver can share a live position only while a delivery is really on its way.
export const ON_THE_WAY_STATUSES = [S.DISPATCHED, S.OUT_FOR_DELIVERY, S.ARRIVED, S.FILLING];

export const DOCUMENT_TYPES = {
  identity_proof: 'Owner identity proof',
  business_registration: 'Business registration or trade licence',
  fssai_licence: 'FSSAI licence or registration',
  gst_certificate: 'GST certificate',
  vehicle_rc: 'Vehicle registration certificate (RC)',
  tanker_registration: 'Civic body tanker registration',
  water_quality_report: 'Water quality test report',
  other: 'Other',
};
// Platform policy: the minimum an admin must have verified before approval.
// This is an operating policy, not legal advice. See docs/COMPLIANCE.md.
export const REQUIRED_SUPPLIER_DOCS = {
  all: ['identity_proof', 'business_registration'],
  drinkingWater: ['fssai_licence'],
  tankerWater: [],
};
export const REQUIRED_TANKER_DOCS = ['vehicle_rc', 'tanker_registration'];

export const SLOT_MINUTES = 30;
export const PAYMENT_WINDOW_MINUTES = 15;
export const TIMEZONE = 'Asia/Kolkata';
