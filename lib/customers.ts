import { randomUUID } from "node:crypto";
import { writeAudit } from "@/lib/audit";
import { asNumber, asString, asStringOrNull, getDb, withTransaction, type Row } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { isIsoDate, todayInColombo } from "@/lib/format";
import type {
  AuthUser,
  Currency,
  CustomerInput,
  CustomerRecord,
  DuplicateGroup,
  DuplicateHit,
  PackageRecord,
  VerificationStatus,
} from "@/lib/types";

const PLACEHOLDERS = new Set([
  "na",
  "n/a",
  "none",
  "null",
  "nil",
  "tbd",
  "tbc",
  "unknown",
  "test",
  "xxx",
  "000",
  "0000",
  "-",
  "--",
  ".",
]);

const SUBSCRIPTION_ALIASES: Record<string, string> = {
  monthly: "monthly",
  month: "monthly",
  "1 month": "monthly",
  yearly: "yearly",
  annual: "yearly",
  annually: "yearly",
  year: "yearly",
  "1 year": "yearly",
  "2 years": "2years",
  "2 year": "2years",
  "2years": "2years",
  "two years": "2years",
  "3 years": "3years",
  "3 year": "3years",
  "3years": "3years",
  "three years": "3years",
};

export async function listPackages(): Promise<PackageRecord[]> {
  const db = await getDb();
  const rows = await db
    .prepare(
      `SELECT code, name, duration_label, duration_months, list_price_cents, list_currency, description, updated_at
       FROM packages ORDER BY duration_months`,
    )
    .all();
  return rows.map(mapPackage);
}

export async function getPackage(code: string): Promise<PackageRecord | null> {
  const db = await getDb();
  const row = await db
    .prepare(
      `SELECT code, name, duration_label, duration_months, list_price_cents, list_currency, description, updated_at
       FROM packages WHERE code = ?`,
    )
    .get(code);
  return row ? mapPackage(row) : null;
}

function mapPackage(row: Row): PackageRecord {
  return {
    code: asString(row, "code"),
    name: asString(row, "name"),
    durationLabel: asString(row, "duration_label"),
    durationMonths: asNumber(row, "duration_months"),
    listPriceCents: asNumber(row, "list_price_cents"),
    listCurrency: asString(row, "list_currency") as Currency,
    description: asString(row, "description"),
    updatedAt: asString(row, "updated_at"),
  };
}

export function resolveSubscription(raw: string, packages: PackageRecord[]): string | null {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!key) return null;
  if (SUBSCRIPTION_ALIASES[key]) return SUBSCRIPTION_ALIASES[key];
  const match = packages.find(
    (pkg) =>
      pkg.code.toLowerCase() === key ||
      pkg.name.toLowerCase() === key ||
      pkg.durationLabel.toLowerCase() === key,
  );
  return match?.code ?? null;
}

export function parseAmountToCents(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) return null;
    const cents = Math.round(value * 100);
    if (Math.abs(value * 100 - cents) > 0.001) return null;
    return cents;
  }
  const text = String(value ?? "")
    .trim()
    .replace(/,/g, "")
    .replace(/^(lkr|usd|rs\.?)\s*/i, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 100_000_000) return null;
  return cents;
}

function cleanLine(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function parsePaymentDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return calendarDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 20000 && value < 80000) {
    const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
    return calendarDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
  }
  const text = cleanLine(value, 40);
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) return calendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
  match = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(text);
  if (match) return calendarDate(Number(match[3]), Number(match[2]), Number(match[1]));
  return null;
}

function calendarDate(year: number, month: number, day: number): string | null {
  if (year < 2015 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (iso > todayInColombo()) return null;
  return iso;
}

function isPlaceholder(value: string): boolean {
  return PLACEHOLDERS.has(value.trim().toLowerCase());
}

export async function parseCustomerFields(input: Record<string, unknown>, packages?: PackageRecord[]): Promise<{
  errors: string[];
  value: CustomerInput | null;
}> {
  const packageList = packages ?? (await listPackages());
  const errors: string[] = [];
  const customerId = cleanLine(input.customerId, 40);
  const fullName = cleanLine(input.fullName, 120);
  const mobile = cleanLine(input.mobile, 24);
  const email = cleanLine(input.email, 120);
  const subscriptionRaw = cleanLine(input.subscriptionCode ?? input.subscription, 80);
  const paymentDate = parsePaymentDate(input.paymentDate);
  const amountCents = parseAmountToCents(input.amount ?? input.amountCents);
  const currency = cleanLine(input.currency, 8).toUpperCase();
  const paymentMethod = cleanLine(input.paymentMethod, 40);
  const paymentReference = cleanLine(input.paymentReference, 64);

  if (!/^[A-Za-z0-9][A-Za-z0-9\-_/.]{0,39}$/.test(customerId)) {
    errors.push("Customer ID is missing or uses unsupported characters.");
  }
  if (fullName.length < 2) errors.push("Customer full name is missing.");
  const mobileDigits = mobile.replace(/\D/g, "");
  if (mobileDigits.length < 8 || mobileDigits.length > 15 || !/^[+0-9][0-9\s\-()]+$/.test(mobile)) {
    errors.push("Mobile number is missing or not a usable phone number.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Email address is missing or invalid.");
  const subscriptionCode = resolveSubscription(subscriptionRaw, packageList);
  if (!subscriptionCode) {
    errors.push("Subscription type must be Monthly, Yearly, 2 Years or 3 Years.");
  }
  if (!paymentDate || !isIsoDate(paymentDate)) {
    errors.push("Actual payment date is missing, not a real date, or is in the future. Use YYYY-MM-DD or DD/MM/YYYY.");
  }
  if (amountCents == null) {
    errors.push("Actual amount paid is missing or not a positive amount with at most two decimal places.");
  }
  if (currency !== "LKR" && currency !== "USD") {
    errors.push("Currency must be LKR or USD. The package currency is not used automatically.");
  }
  if (paymentMethod.length < 2 || isPlaceholder(paymentMethod)) errors.push("Payment method is missing.");
  if (paymentReference.length < 2 || isPlaceholder(paymentReference)) {
    errors.push("Payment reference is missing. Enter the receipt or transaction reference from the payment record.");
  }

  if (errors.length || !subscriptionCode || !paymentDate || amountCents == null) {
    return { errors, value: null };
  }

  return {
    errors: [],
    value: {
      customerId,
      fullName,
      mobile,
      email,
      subscriptionCode,
      paymentDate,
      amountCents,
      currency: currency as Currency,
      paymentMethod,
      paymentReference,
    },
  };
}

function mapCustomer(row: Row): CustomerRecord {
  return {
    id: asString(row, "id"),
    customerId: asString(row, "customer_id"),
    fullName: asString(row, "full_name"),
    mobile: asString(row, "mobile"),
    email: asString(row, "email"),
    subscriptionCode: asString(row, "subscription_code"),
    paymentDate: asString(row, "payment_date"),
    amountCents: asNumber(row, "amount_cents"),
    currency: asString(row, "currency") as Currency,
    paymentMethod: asString(row, "payment_method"),
    paymentReference: asString(row, "payment_reference"),
    verificationStatus: asString(row, "verification_status") as VerificationStatus,
    verificationNote: asStringOrNull(row, "verification_note"),
    verifiedAt: asStringOrNull(row, "verified_at"),
    verifiedByName: asStringOrNull(row, "verified_by_name"),
    createdAt: asString(row, "created_at"),
    updatedAt: asString(row, "updated_at"),
  };
}

const CUSTOMER_SELECT = `
  SELECT c.*, u.display_name AS verified_by_name
  FROM customers c
  LEFT JOIN users u ON u.id = c.verified_by
`;

export async function getCustomer(id: string): Promise<CustomerRecord | null> {
  const db = await getDb();
  const row = await db.prepare(`${CUSTOMER_SELECT} WHERE c.id = ?`).get(id);
  return row ? mapCustomer(row) : null;
}

export async function getIssuedInvoiceNumber(customerRowId: string): Promise<string | null> {
  const db = await getDb();
  const row = await db
    .prepare(`SELECT invoice_number FROM invoices WHERE customer_row_id = ? AND status = 'issued' LIMIT 1`)
    .get(customerRowId);
  return row ? asString(row, "invoice_number") : null;
}

function likeTerm(value: string): string {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export async function listCustomers(options: {
  q?: string;
  status?: string;
  packageCode?: string;
  page: number;
  pageSize: number;
}): Promise<{ rows: CustomerRecord[]; total: number }> {
  const where: string[] = [];
  const params: Array<string | number> = [];
  const q = options.q?.trim() ?? "";
  if (q) {
    where.push(
      `(c.customer_id LIKE ? ESCAPE '\\' OR c.full_name LIKE ? ESCAPE '\\' OR c.mobile LIKE ? ESCAPE '\\' OR REPLACE(REPLACE(c.mobile, ' ', ''), '-', '') LIKE ? ESCAPE '\\')`,
    );
    const term = likeTerm(q);
    params.push(term, term, term, likeTerm(q.replace(/\D/g, "") || q));
  }
  if (options.status === "pending" || options.status === "verified" || options.status === "rejected") {
    where.push("c.verification_status = ?");
    params.push(options.status);
  }
  if (options.packageCode) {
    where.push("c.subscription_code = ?");
    params.push(options.packageCode);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const db = await getDb();
  const totalRow = await db.prepare(`SELECT COUNT(*) AS n FROM customers c ${clause}`).get(...params);
  const total = Number(totalRow?.n ?? 0);
  const rows = (
    await db
      .prepare(`${CUSTOMER_SELECT} ${clause} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, options.pageSize, (options.page - 1) * options.pageSize)
  ).map(mapCustomer);
  return { rows, total };
}

export async function listInvoiceableCustomers(): Promise<CustomerRecord[]> {
  const db = await getDb();
  const rows = await db
    .prepare(
      `${CUSTOMER_SELECT}
       WHERE c.verification_status = 'verified'
         AND NOT EXISTS (
           SELECT 1 FROM invoices i WHERE i.customer_row_id = c.id AND i.status = 'issued'
         )
       ORDER BY LOWER(c.customer_id)`,
    )
    .all();
  return rows.map(mapCustomer);
}

function digits(mobile: string): string {
  return mobile.replace(/\D/g, "");
}

export async function findDuplicateHits(input: CustomerInput, excludeId?: string): Promise<DuplicateHit[]> {
  const db = await getDb();
  const rows = (
    await db.prepare(`SELECT id, customer_id, full_name, mobile, email FROM customers`).all()
  )
    .map((row) => ({
      id: asString(row, "id"),
      customerId: asString(row, "customer_id"),
      fullName: asString(row, "full_name"),
      mobile: asString(row, "mobile"),
      email: asString(row, "email"),
    }));
  const hits: DuplicateHit[] = [];
  const mobileKey = digits(input.mobile);
  const emailKey = input.email.toLowerCase();
  for (const row of rows) {
    if (excludeId && row.id === excludeId) continue;
    if (row.customerId.toLowerCase() === input.customerId.toLowerCase()) {
      hits.push({ ...row, reason: "Same customer ID" });
      continue;
    }
    if (mobileKey && digits(row.mobile) === mobileKey) {
      hits.push({ ...row, reason: "Same mobile number" });
    } else if (row.email.toLowerCase() === emailKey) {
      hits.push({ ...row, reason: "Same email address" });
    }
  }
  return hits;
}

export async function findDuplicateGroups(): Promise<DuplicateGroup[]> {
  const db = await getDb();
  const rows = (
    await db.prepare(`SELECT id, customer_id, full_name, mobile, email FROM customers`).all()
  )
    .map((row) => ({
      id: asString(row, "id"),
      customerId: asString(row, "customer_id"),
      fullName: asString(row, "full_name"),
      mobile: asString(row, "mobile"),
      email: asString(row, "email"),
    }));
  const groups: DuplicateGroup[] = [];
  const byMobile = new Map<string, typeof rows>();
  const byEmail = new Map<string, typeof rows>();
  for (const row of rows) {
    const mobileKey = digits(row.mobile);
    const emailKey = row.email.toLowerCase();
    if (mobileKey) byMobile.set(mobileKey, [...(byMobile.get(mobileKey) ?? []), row]);
    if (emailKey) byEmail.set(emailKey, [...(byEmail.get(emailKey) ?? []), row]);
  }
  for (const list of byMobile.values()) {
    if (list.length > 1) {
      groups.push({
        kind: "mobile",
        label: `Mobile ${list[0].mobile}`,
        customers: list.map((row) => ({ ...row, reason: "Same mobile number" })),
      });
    }
  }
  for (const list of byEmail.values()) {
    if (list.length > 1) {
      groups.push({
        kind: "email",
        label: `Email ${list[0].email}`,
        customers: list.map((row) => ({ ...row, reason: "Same email address" })),
      });
    }
  }
  return groups;
}

export async function duplicateCustomerIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const group of await findDuplicateGroups()) {
    for (const customer of group.customers) ids.add(customer.id);
  }
  return ids;
}

async function customerIdTaken(customerId: string, excludeId?: string): Promise<boolean> {
  const db = await getDb();
  const row = await db
    .prepare(`SELECT id FROM customers WHERE LOWER(customer_id) = LOWER(?) AND id <> ?`)
    .get(customerId, excludeId ?? "");
  return Boolean(row);
}

function paymentChanged(existing: CustomerRecord, next: CustomerInput): boolean {
  return (
    existing.subscriptionCode !== next.subscriptionCode ||
    existing.paymentDate !== next.paymentDate ||
    existing.amountCents !== next.amountCents ||
    existing.currency !== next.currency ||
    existing.paymentMethod !== next.paymentMethod ||
    existing.paymentReference !== next.paymentReference
  );
}

export async function createCustomer(actor: AuthUser, body: unknown) {
  const input = (body ?? {}) as Record<string, unknown>;
  const parsed = await parseCustomerFields(input);
  if (!parsed.value) throw new HttpError(400, parsed.errors[0] ?? "Customer details are incomplete.");
  if (await customerIdTaken(parsed.value.customerId)) {
    throw new HttpError(409, `Customer ID ${parsed.value.customerId} already exists.`);
  }
  const duplicates = (await findDuplicateHits(parsed.value)).filter((hit) => hit.reason !== "Same customer ID");
  if (duplicates.length && input.acknowledgeDuplicates !== true) {
    throw new HttpError(409, "Possible duplicate customer records.", { duplicates });
  }
  const id = randomUUID();
  const now = new Date().toISOString();
  const value = parsed.value;
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO customers (
        id, customer_id, full_name, mobile, email, subscription_code, payment_date, amount_cents, currency,
        payment_method, payment_reference, verification_status, verification_note, verified_at, verified_by,
        created_at, updated_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, ?, ?, ?)`,
    )
    .run(
      id,
      value.customerId,
      value.fullName,
      value.mobile,
      value.email,
      value.subscriptionCode,
      value.paymentDate,
      value.amountCents,
      value.currency,
      value.paymentMethod,
      value.paymentReference,
      now,
      now,
      actor.id,
    );
  await writeAudit(actor, "customer.create", "customer", id, `Added customer ${value.customerId} as pending verification.`);
  return id;
}

export async function updateCustomer(actor: AuthUser, id: string, body: unknown) {
  const existing = await getCustomer(id);
  if (!existing) throw new HttpError(404, "Customer not found.");
  const input = (body ?? {}) as Record<string, unknown>;
  const parsed = await parseCustomerFields({
    customerId: input.customerId ?? existing.customerId,
    fullName: input.fullName,
    mobile: input.mobile,
    email: input.email,
    subscriptionCode: input.subscriptionCode,
    paymentDate: input.paymentDate,
    amount: typeof input.amount === "number" ? input.amount : input.amount,
    amountCents: input.amountCents,
    currency: input.currency,
    paymentMethod: input.paymentMethod,
    paymentReference: input.paymentReference,
  });
  if (!parsed.value) throw new HttpError(400, parsed.errors[0] ?? "Customer details are incomplete.");
  if (await customerIdTaken(parsed.value.customerId, id)) {
    throw new HttpError(409, `Customer ID ${parsed.value.customerId} already exists.`);
  }
  const changedPayment = paymentChanged(existing, parsed.value);
  const issued = await getIssuedInvoiceNumber(id);
  if (issued && changedPayment) {
    throw new HttpError(
      409,
      `Payment details are locked because invoice ${issued} is issued. Void that invoice before correcting the payment.`,
    );
  }
  const duplicates = await findDuplicateHits(parsed.value, id);
  if (duplicates.length && input.acknowledgeDuplicates !== true) {
    throw new HttpError(409, "Possible duplicate customer records.", { duplicates });
  }
  const now = new Date().toISOString();
  const value = parsed.value;
  const resetVerification = changedPayment;
  const db = await getDb();
  await db
    .prepare(
      `UPDATE customers SET
        customer_id = ?, full_name = ?, mobile = ?, email = ?, subscription_code = ?, payment_date = ?,
        amount_cents = ?, currency = ?, payment_method = ?, payment_reference = ?,
        verification_status = ?, verification_note = ?, verified_at = ?, verified_by = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      value.customerId,
      value.fullName,
      value.mobile,
      value.email,
      value.subscriptionCode,
      value.paymentDate,
      value.amountCents,
      value.currency,
      value.paymentMethod,
      value.paymentReference,
      resetVerification ? "pending" : existing.verificationStatus,
      resetVerification ? null : existing.verificationNote,
      resetVerification ? null : existing.verifiedAt,
      resetVerification ? null : await verifiedById(id),
      now,
      id,
    );
  await writeAudit(
    actor,
    "customer.update",
    "customer",
    id,
    resetVerification
      ? `Updated customer ${value.customerId}. Payment details changed, so verification returned to pending.`
      : `Updated customer ${value.customerId}. Payment details were not changed.`,
  );
}

async function verifiedById(customerRowId: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.prepare("SELECT verified_by FROM customers WHERE id = ?").get(customerRowId);
  return row ? asStringOrNull(row, "verified_by") : null;
}

export async function setVerification(actor: AuthUser, id: string, body: unknown) {
  const existing = await getCustomer(id);
  if (!existing) throw new HttpError(404, "Customer not found.");
  const input = (body ?? {}) as { action?: unknown; confirm?: unknown; note?: unknown };
  const action = input.action;
  const note = cleanLine(input.note, 300);
  const issued = await getIssuedInvoiceNumber(id);
  if (action === "verify") {
    if (input.confirm !== true) {
      throw new HttpError(400, "Confirm that the payment date, amount, currency, method and reference match the records.");
    }
    const parsed = await parseCustomerFields({
      ...existing,
      amount: (existing.amountCents / 100).toFixed(2),
    });
    if (!parsed.value) {
      throw new HttpError(400, parsed.errors[0] ?? "This record is incomplete and cannot be verified.");
    }
    const now = new Date().toISOString();
    const db = await getDb();
    await db
      .prepare(
        `UPDATE customers SET verification_status = 'verified', verification_note = ?, verified_at = ?, verified_by = ?, updated_at = ? WHERE id = ?`,
      )
      .run(note || null, now, actor.id, now, id);
    await writeAudit(actor, "customer.verify", "customer", id, `Verified the recorded payment for customer ${existing.customerId}.`);
    return;
  }
  if (action === "reject") {
    if (issued) {
      throw new HttpError(409, `Invoice ${issued} is issued. Void it before rejecting this payment.`);
    }
    if (note.length < 5) throw new HttpError(400, "Enter a short reason for rejecting this record.");
    const now = new Date().toISOString();
    const db = await getDb();
    await db
      .prepare(
        `UPDATE customers SET verification_status = 'rejected', verification_note = ?, verified_at = NULL, verified_by = NULL, updated_at = ? WHERE id = ?`,
      )
      .run(note, now, id);
    await writeAudit(actor, "customer.reject", "customer", id, `Rejected customer ${existing.customerId}. ${note}`);
    return;
  }
  if (action === "revoke") {
    if (issued) {
      throw new HttpError(409, `Invoice ${issued} is issued. Void it before returning this payment to pending.`);
    }
    if (note.length < 8) throw new HttpError(400, "Enter why this verification is being withdrawn.");
    const now = new Date().toISOString();
    const db = await getDb();
    await db
      .prepare(
        `UPDATE customers SET verification_status = 'pending', verification_note = ?, verified_at = NULL, verified_by = NULL, updated_at = ? WHERE id = ?`,
      )
      .run(note, now, id);
    await writeAudit(actor, "customer.revoke", "customer", id, `Returned customer ${existing.customerId} to pending verification. ${note}`);
    return;
  }
  throw new HttpError(400, "Choose verify, reject or revoke.");
}

export async function deleteCustomer(actor: AuthUser, id: string, body: unknown) {
  const existing = await getCustomer(id);
  if (!existing) throw new HttpError(404, "Customer not found.");
  const confirmId = cleanLine((body as { confirmCustomerId?: unknown })?.confirmCustomerId, 40);
  if (confirmId !== existing.customerId) {
    throw new HttpError(400, "Type the customer ID to confirm removal.");
  }
  const db = await getDb();
  const invoice = await db.prepare("SELECT invoice_number FROM invoices WHERE customer_row_id = ? LIMIT 1").get(id);
  if (invoice) {
    throw new HttpError(409, "This customer has invoice history and cannot be removed.");
  }
  await db.prepare("DELETE FROM customers WHERE id = ?").run(id);
  await writeAudit(actor, "customer.delete", "customer", id, `Removed customer ${existing.customerId} before any invoice was issued.`);
}

export async function updatePackage(actor: AuthUser, code: string, body: unknown) {
  const existing = await getPackage(code);
  if (!existing) throw new HttpError(404, "Subscription package not found.");
  const input = (body ?? {}) as { listPrice?: unknown; listCurrency?: unknown; description?: unknown };
  const cents = parseAmountToCents(input.listPrice);
  const currency = cleanLine(input.listCurrency, 8).toUpperCase();
  const description = cleanLine(input.description, 240);
  if (cents == null) throw new HttpError(400, "Enter a list price greater than zero, with at most two decimal places.");
  if (currency !== "LKR" && currency !== "USD") throw new HttpError(400, "List price currency must be LKR or USD.");
  if (description.length < 10) throw new HttpError(400, "Enter the service description used on invoices.");
  const now = new Date().toISOString();
  const db = await getDb();
  await db
    .prepare(
      `UPDATE packages SET list_price_cents = ?, list_currency = ?, description = ?, updated_at = ? WHERE code = ?`,
    )
    .run(cents, currency, description, now, code);
  await writeAudit(
    actor,
    "package.update",
    "package",
    code,
    `Updated the list price for ${existing.name}. Recorded customer payments and issued invoices were not changed.`,
  );
}

export async function insertImportedCustomers(actor: AuthUser, rows: CustomerInput[]): Promise<number> {
  if (rows.length === 0) return 0;
  const now = new Date().toISOString();
  await withTransaction(async () => {
    const db = await getDb();
    const statement = db.prepare(
      `INSERT INTO customers (
        id, customer_id, full_name, mobile, email, subscription_code, payment_date, amount_cents, currency,
        payment_method, payment_reference, verification_status, created_at, updated_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    );
    for (const value of rows) {
      await statement.run(
        randomUUID(),
        value.customerId,
        value.fullName,
        value.mobile,
        value.email,
        value.subscriptionCode,
        value.paymentDate,
        value.amountCents,
        value.currency,
        value.paymentMethod,
        value.paymentReference,
        now,
        now,
        actor.id,
      );
    }
  });
  return rows.length;
}
