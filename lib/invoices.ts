import { randomUUID } from "node:crypto";
import { writeAudit } from "@/lib/audit";
import { MAX_BULK } from "@/lib/company";
import { getCustomer, getPackage, parseCustomerFields } from "@/lib/customers";
import { asNumber, asString, asStringOrNull, getDb, withTransaction, type Row } from "@/lib/db";
import { todayInColombo } from "@/lib/format";
import { HttpError } from "@/lib/http";
import type {
  AuthUser,
  BlockedRecord,
  Currency,
  CustomerRecord,
  GeneratedInvoice,
  InvoicePreview,
  InvoiceRecord,
} from "@/lib/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapInvoice(row: Row): InvoiceRecord {
  return {
    id: asString(row, "id"),
    invoiceNumber: asString(row, "invoice_number"),
    customerRowId: asString(row, "customer_row_id"),
    customerId: asString(row, "customer_id"),
    customerName: asString(row, "customer_name"),
    mobile: asString(row, "mobile"),
    email: asString(row, "email"),
    subscriptionCode: asString(row, "subscription_code"),
    subscriptionName: asString(row, "subscription_name"),
    durationLabel: asString(row, "duration_label"),
    description: asString(row, "description"),
    paymentDate: asString(row, "payment_date"),
    amountCents: asNumber(row, "amount_cents"),
    currency: asString(row, "currency") as Currency,
    paymentMethod: asString(row, "payment_method"),
    paymentReference: asString(row, "payment_reference"),
    verificationStatus: asString(row, "verification_status"),
    verifiedAt: asStringOrNull(row, "verified_at"),
    documentDate: asString(row, "document_date"),
    status: asString(row, "status") as "issued" | "void",
    voidReason: asStringOrNull(row, "void_reason"),
    createdAt: asString(row, "created_at"),
    createdByName: asString(row, "created_by_name"),
  };
}

const INVOICE_SELECT = `
  SELECT i.*, u.display_name AS created_by_name
  FROM invoices i
  JOIN users u ON u.id = i.created_by
`;

export async function getInvoice(id: string): Promise<InvoiceRecord | null> {
  const db = await getDb();
  const row = await db.prepare(`${INVOICE_SELECT} WHERE i.id = ?`).get(id);
  return row ? mapInvoice(row) : null;
}

export async function listInvoices(): Promise<InvoiceRecord[]> {
  const db = await getDb();
  return (await db.prepare(`${INVOICE_SELECT} ORDER BY i.created_at DESC`).all()).map(mapInvoice);
}

export async function listInvoicesForCustomer(customerRowId: string): Promise<InvoiceRecord[]> {
  const db = await getDb();
  return (
    await db.prepare(`${INVOICE_SELECT} WHERE i.customer_row_id = ? ORDER BY i.created_at DESC`).all(customerRowId)
  ).map(mapInvoice);
}

function assertIds(ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new HttpError(400, "Select at least one customer.");
  }
  if (ids.length > MAX_BULK) {
    throw new HttpError(400, `Select at most ${MAX_BULK} records at a time.`);
  }
  const unique = [...new Set(ids.map((id) => String(id)))];
  if (unique.some((id) => !UUID.test(id))) {
    throw new HttpError(400, "The selection contains an invalid record.");
  }
  return unique;
}

async function assess(customer: CustomerRecord | null, missingId: string): Promise<{ preview?: InvoicePreview; blocked?: BlockedRecord }> {
  if (!customer) {
    return {
      blocked: {
        customerRowId: missingId,
        customerId: "Unknown",
        customerName: "Unknown record",
        reasons: ["Customer record was not found."],
      },
    };
  }
  const reasons: string[] = [];
  const parsed = await parseCustomerFields({
    ...customer,
    amount: (customer.amountCents / 100).toFixed(2),
  });
  reasons.push(...parsed.errors);
  if (customer.verificationStatus !== "verified") {
    reasons.push("Payment is not verified. An administrator must verify the actual payment before an invoice can be generated.");
  }
  const db = await getDb();
  const issued = await db
    .prepare(`SELECT invoice_number FROM invoices WHERE customer_row_id = ? AND status = 'issued' LIMIT 1`)
    .get(customer.id);
  if (issued) reasons.push(`Issued invoice ${asString(issued, "invoice_number")} already exists.`);
  const pkg = await getPackage(customer.subscriptionCode);
  if (!pkg) reasons.push("Subscription package was not found.");
  if (reasons.length || !pkg || !customer.verifiedAt) {
    return {
      blocked: {
        customerRowId: customer.id,
        customerId: customer.customerId,
        customerName: customer.fullName,
        reasons: reasons.length ? reasons : ["Payment is not verified."],
      },
    };
  }
  return {
    preview: {
      customerRowId: customer.id,
      customerId: customer.customerId,
      customerName: customer.fullName,
      mobile: customer.mobile,
      email: customer.email,
      subscriptionName: pkg.name,
      durationLabel: pkg.durationLabel,
      description: pkg.description,
      paymentDate: customer.paymentDate,
      amountCents: customer.amountCents,
      currency: customer.currency,
      paymentMethod: customer.paymentMethod,
      paymentReference: customer.paymentReference,
      verifiedAt: customer.verifiedAt,
    },
  };
}

export async function previewInvoices(ids: unknown): Promise<{ ready: InvoicePreview[]; blocked: BlockedRecord[] }> {
  const unique = assertIds(ids);
  const ready: InvoicePreview[] = [];
  const blocked: BlockedRecord[] = [];
  for (const id of unique) {
    const result = await assess(await getCustomer(id), id);
    if (result.preview) ready.push(result.preview);
    if (result.blocked) blocked.push(result.blocked);
  }
  return { ready, blocked };
}

export async function generateInvoices(actor: AuthUser, ids: unknown): Promise<{ invoices: GeneratedInvoice[]; blocked: BlockedRecord[] }> {
  const preview = await previewInvoices(ids);
  if (preview.ready.length === 0) {
    throw new HttpError(400, "No selected record is ready for an invoice.", {
      invoices: [],
      blocked: preview.blocked,
    });
  }
  const documentDate = todayInColombo();
  const created: GeneratedInvoice[] = [];
  const blocked = [...preview.blocked];
  await withTransaction(async () => {
    const db = await getDb();
    for (const item of preview.ready) {
      const again = await assess(await getCustomer(item.customerRowId), item.customerRowId);
      if (!again.preview) {
        if (again.blocked) blocked.push(again.blocked);
        continue;
      }
      const snapshot = again.preview;
      await db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'invoice'").run();
      const counter = await db.prepare("SELECT value FROM counters WHERE name = 'invoice'").get();
      const invoiceNumber = `WE4U-${String(Number(counter?.value)).padStart(6, "0")}`;
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      const customer = await getCustomer(snapshot.customerRowId);
      await db.prepare(
        `INSERT INTO invoices (
          id, invoice_number, customer_row_id, customer_id, customer_name, mobile, email,
          subscription_code, subscription_name, duration_label, description, payment_date,
          amount_cents, currency, payment_method, payment_reference, verification_status, verified_at,
          document_date, status, created_at, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Verified', ?, ?, 'issued', ?, ?)`,
      ).run(
        id,
        invoiceNumber,
        snapshot.customerRowId,
        snapshot.customerId,
        snapshot.customerName,
        snapshot.mobile,
        snapshot.email,
        customer?.subscriptionCode ?? "",
        snapshot.subscriptionName,
        snapshot.durationLabel,
        snapshot.description,
        snapshot.paymentDate,
        snapshot.amountCents,
        snapshot.currency,
        snapshot.paymentMethod,
        snapshot.paymentReference,
        snapshot.verifiedAt,
        documentDate,
        createdAt,
        actor.id,
      );
      await writeAudit(
        actor,
        "invoice.create",
        "invoice",
        id,
        `Issued reconstructed invoice ${invoiceNumber} for customer ${snapshot.customerId} using the verified payment amount.`,
      );
      created.push({
        id,
        invoiceNumber,
        customerId: snapshot.customerId,
        customerName: snapshot.customerName,
        paymentDate: snapshot.paymentDate,
        amountCents: snapshot.amountCents,
        currency: snapshot.currency,
      });
    }
    if (created.length === 0) {
      throw new HttpError(400, "No selected record is ready for an invoice.", { invoices: [], blocked });
    }
  });
  return { invoices: created, blocked };
}

export async function voidInvoice(actor: AuthUser, id: string, body: unknown) {
  const invoice = await getInvoice(id);
  if (!invoice) throw new HttpError(404, "Invoice not found.");
  if (invoice.status !== "issued") throw new HttpError(400, "This invoice is already void.");
  const reason = String((body as { reason?: unknown })?.reason ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (reason.length < 8 || reason.length > 300) {
    throw new HttpError(400, "Enter a reason of at least 8 characters.");
  }
  const db = await getDb();
  await db.prepare(`UPDATE invoices SET status = 'void', void_reason = ? WHERE id = ? AND status = 'issued'`).run(reason, id);
  await writeAudit(actor, "invoice.void", "invoice", id, `Voided invoice ${invoice.invoiceNumber}. ${reason}`);
}

export async function listHnb(filters: { from?: string; to?: string; currency?: string }): Promise<InvoiceRecord[]> {
  const where = ["i.status = 'issued'"];
  const params: string[] = [];
  if (filters.from && /^\d{4}-\d{2}-\d{2}$/.test(filters.from)) {
    where.push("i.payment_date >= ?");
    params.push(filters.from);
  }
  if (filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.to)) {
    where.push("i.payment_date <= ?");
    params.push(filters.to);
  }
  if (filters.currency === "LKR" || filters.currency === "USD") {
    where.push("i.currency = ?");
    params.push(filters.currency);
  }
  const db = await getDb();
  return (await db.prepare(`${INVOICE_SELECT} WHERE ${where.join(" AND ")} ORDER BY i.invoice_number`).all(...params)).map(mapInvoice);
}

export async function invoicesByIds(ids: string[]): Promise<InvoiceRecord[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0 || unique.length > MAX_BULK) {
    throw new HttpError(400, `Choose between 1 and ${MAX_BULK} invoices.`);
  }
  if (unique.some((id) => !UUID.test(id))) throw new HttpError(400, "Invalid invoice selection.");
  const rows = await Promise.all(unique.map((id) => getInvoice(id)));
  if (rows.some((row) => !row)) throw new HttpError(404, "One or more invoices were not found.");
  return rows as InvoiceRecord[];
}
