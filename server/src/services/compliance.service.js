import { DOCUMENT_TYPES, REQUIRED_SUPPLIER_DOCS, REQUIRED_TANKER_DOCS } from '../constants.js';

const isCurrent = (d) => d.status === 'verified' && (!d.expiresAt || d.expiresAt > new Date());
const latest = (docs, type) => docs.filter((d) => d.type === type).sort((a, b) => b.createdAt - a.createdAt)
  .find(isCurrent);

export const requiredSupplierDocs = (services) => [
  ...REQUIRED_SUPPLIER_DOCS.all,
  ...(services.drinkingWater ? REQUIRED_SUPPLIER_DOCS.drinkingWater : []),
  ...(services.tankerWater ? REQUIRED_SUPPLIER_DOCS.tankerWater : []),
];

function check(docs, required) {
  const found = required.map((type) => latest(docs, type));
  const missing = required.filter((_, i) => !found[i]).map((type) => ({ type, label: DOCUMENT_TYPES[type] }));
  const expiries = found.filter((d) => d?.expiresAt).map((d) => d.expiresAt);
  return { missing, validUntil: missing.length || !expiries.length ? null : new Date(Math.min(...expiries)) };
}

export const supplierCompliance = (s) => check(s.documents, requiredSupplierDocs(s.services));
export const tankerCompliance = (t) => check(t.documents, REQUIRED_TANKER_DOCS);
export const potabilityEvidence = (t) => latest(t.documents, 'water_quality_report');

/** True only while an admin-verified water quality report is still in date. */
export const isPotable = (t) => Boolean(t.potableVerifiedUntil && t.potableVerifiedUntil > new Date());

/** Query fragment: compliance has no expiry, or the expiry is still ahead. */
export const complianceCurrent = () => ({ $or: [{ complianceValidUntil: null }, { complianceValidUntil: { $gt: new Date() } }] });
export const isBookable = (s) => s.status === 'approved' && s.acceptingOrders
  && (!s.complianceValidUntil || s.complianceValidUntil > new Date());
