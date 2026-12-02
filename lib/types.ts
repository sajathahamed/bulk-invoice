export const CURRENCIES = ["LKR", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const VERIFICATION_STATUSES = ["pending", "verified", "rejected"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export type PackageRecord = {
  code: string;
  name: string;
  durationLabel: string;
  durationMonths: number;
  listPriceCents: number;
  listCurrency: Currency;
  description: string;
  updatedAt: string;
};

export type CustomerInput = {
  customerId: string;
  fullName: string;
  mobile: string;
  email: string;
  subscriptionCode: string;
  paymentDate: string;
  amountCents: number;
  currency: Currency;
  paymentMethod: string;
  paymentReference: string;
};

export type CustomerRecord = CustomerInput & {
  id: string;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  verifiedAt: string | null;
  verifiedByName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DuplicateHit = {
  id: string;
  customerId: string;
  fullName: string;
  mobile: string;
  email: string;
  reason: string;
};

export type DuplicateGroup = {
  kind: "mobile" | "email";
  label: string;
  customers: DuplicateHit[];
};

export type InvoicePreview = {
  customerRowId: string;
  customerId: string;
  customerName: string;
  mobile: string;
  email: string;
  subscriptionName: string;
  durationLabel: string;
  description: string;
  paymentDate: string;
  amountCents: number;
  currency: Currency;
  paymentMethod: string;
  paymentReference: string;
  verifiedAt: string;
};

export type BlockedRecord = {
  customerRowId: string;
  customerId: string;
  customerName: string;
  reasons: string[];
};

export type InvoiceRecord = {
  id: string;
  invoiceNumber: string;
  customerRowId: string;
  customerId: string;
  customerName: string;
  mobile: string;
  email: string;
  subscriptionCode: string;
  subscriptionName: string;
  durationLabel: string;
  description: string;
  paymentDate: string;
  amountCents: number;
  currency: Currency;
  paymentMethod: string;
  paymentReference: string;
  verificationStatus: string;
  verifiedAt: string | null;
  documentDate: string;
  status: "issued" | "void";
  voidReason: string | null;
  createdAt: string;
  createdByName: string;
};

export type GeneratedInvoice = {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  paymentDate: string;
  amountCents: number;
  currency: Currency;
};

export type AuditEntry = {
  id: string;
  username: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
};

export type AuthUser = {
  id: string;
  username: string;
  displayName: string;
  sessionId: string;
};
