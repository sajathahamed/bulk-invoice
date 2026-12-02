import { asNumber, asString, getDb } from "@/lib/db";
import { findDuplicateGroups, listPackages } from "@/lib/customers";
import type { Currency } from "@/lib/types";

export type MoneyTotal = { currency: Currency; cents: number; count: number };

export async function getDashboard() {
  const db = await getDb();
  const count = async (sql: string) => {
    const row = await db.prepare(sql).get();
    return Number(row?.n ?? 0);
  };
  const money = async (sql: string): Promise<MoneyTotal[]> =>
    (
      await db.prepare(sql).all()
    ).map((row) => ({
      currency: asString(row, "currency") as Currency,
      cents: asNumber(row, "cents"),
      count: asNumber(row, "n"),
    }));

  const packageCounts = new Map<string, number>();
  for (const row of await db.prepare("SELECT subscription_code AS code, COUNT(*) AS n FROM customers GROUP BY subscription_code").all()) {
    packageCounts.set(asString(row, "code"), asNumber(row, "n"));
  }

  const pending = (
    await db
      .prepare(
        `SELECT id, customer_id, full_name, payment_date, currency, amount_cents
         FROM customers WHERE verification_status = 'pending'
         ORDER BY created_at DESC LIMIT 6`,
      )
      .all()
  ).map((row) => ({
    id: asString(row, "id"),
    customerId: asString(row, "customer_id"),
    fullName: asString(row, "full_name"),
    paymentDate: asString(row, "payment_date"),
    currency: asString(row, "currency") as Currency,
    amountCents: asNumber(row, "amount_cents"),
  }));

  const recentInvoices = (
    await db
      .prepare(
        `SELECT id, invoice_number, customer_name, customer_id, currency, amount_cents, document_date, status
         FROM invoices ORDER BY created_at DESC LIMIT 6`,
      )
      .all()
  ).map((row) => ({
    id: asString(row, "id"),
    invoiceNumber: asString(row, "invoice_number"),
    customerName: asString(row, "customer_name"),
    customerId: asString(row, "customer_id"),
    currency: asString(row, "currency") as Currency,
    amountCents: asNumber(row, "amount_cents"),
    documentDate: asString(row, "document_date"),
    status: asString(row, "status"),
  }));

  const packages = await listPackages();
  return {
    customers: await count("SELECT COUNT(*) AS n FROM customers"),
    invoices: await count("SELECT COUNT(*) AS n FROM invoices WHERE status = 'issued'"),
    verified: await count("SELECT COUNT(*) AS n FROM customers WHERE verification_status = 'verified'"),
    pending: await count("SELECT COUNT(*) AS n FROM customers WHERE verification_status = 'pending'"),
    rejected: await count("SELECT COUNT(*) AS n FROM customers WHERE verification_status = 'rejected'"),
    packages: packages.map((pkg) => ({ ...pkg, customers: packageCounts.get(pkg.code) ?? 0 })),
    invoiceTotals: await money(
      "SELECT currency, COALESCE(SUM(amount_cents), 0) AS cents, COUNT(*) AS n FROM invoices WHERE status = 'issued' GROUP BY currency",
    ),
    verifiedTotals: await money(
      "SELECT currency, COALESCE(SUM(amount_cents), 0) AS cents, COUNT(*) AS n FROM customers WHERE verification_status = 'verified' GROUP BY currency",
    ),
    duplicateGroups: (await findDuplicateGroups()).length,
    pendingRows: pending,
    recentInvoices,
  };
}
