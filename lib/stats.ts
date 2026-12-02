import { asNumber, asString, getDb } from "@/lib/db";
import { findDuplicateGroups, listPackages } from "@/lib/customers";
import type { Currency } from "@/lib/types";

export type MoneyTotal = { currency: Currency; cents: number; count: number };

export function getDashboard() {
  const db = getDb();
  const count = (sql: string) => {
    const row = db.prepare(sql).get() as { n?: number | bigint } | undefined;
    return Number(row?.n ?? 0);
  };
  const money = (sql: string): MoneyTotal[] =>
    db
      .prepare(sql)
      .all()
      .map((row) => ({
        currency: asString(row, "currency") as Currency,
        cents: asNumber(row, "cents"),
        count: asNumber(row, "n"),
      }));

  const packageCounts = new Map<string, number>();
  for (const row of db.prepare("SELECT subscription_code AS code, COUNT(*) AS n FROM customers GROUP BY subscription_code").all()) {
    packageCounts.set(asString(row, "code"), asNumber(row, "n"));
  }

  const pending = db
    .prepare(
      `SELECT id, customer_id, full_name, payment_date, currency, amount_cents
       FROM customers WHERE verification_status = 'pending'
       ORDER BY created_at DESC LIMIT 6`,
    )
    .all()
    .map((row) => ({
      id: asString(row, "id"),
      customerId: asString(row, "customer_id"),
      fullName: asString(row, "full_name"),
      paymentDate: asString(row, "payment_date"),
      currency: asString(row, "currency") as Currency,
      amountCents: asNumber(row, "amount_cents"),
    }));

  const recentInvoices = db
    .prepare(
      `SELECT id, invoice_number, customer_name, customer_id, currency, amount_cents, document_date, status
       FROM invoices ORDER BY created_at DESC LIMIT 6`,
    )
    .all()
    .map((row) => ({
      id: asString(row, "id"),
      invoiceNumber: asString(row, "invoice_number"),
      customerName: asString(row, "customer_name"),
      customerId: asString(row, "customer_id"),
      currency: asString(row, "currency") as Currency,
      amountCents: asNumber(row, "amount_cents"),
      documentDate: asString(row, "document_date"),
      status: asString(row, "status"),
    }));

  return {
    customers: count("SELECT COUNT(*) AS n FROM customers"),
    invoices: count("SELECT COUNT(*) AS n FROM invoices WHERE status = 'issued'"),
    verified: count("SELECT COUNT(*) AS n FROM customers WHERE verification_status = 'verified'"),
    pending: count("SELECT COUNT(*) AS n FROM customers WHERE verification_status = 'pending'"),
    rejected: count("SELECT COUNT(*) AS n FROM customers WHERE verification_status = 'rejected'"),
    packages: listPackages().map((pkg) => ({ ...pkg, customers: packageCounts.get(pkg.code) ?? 0 })),
    invoiceTotals: money(
      "SELECT currency, COALESCE(SUM(amount_cents), 0) AS cents, COUNT(*) AS n FROM invoices WHERE status = 'issued' GROUP BY currency",
    ),
    verifiedTotals: money(
      "SELECT currency, COALESCE(SUM(amount_cents), 0) AS cents, COUNT(*) AS n FROM customers WHERE verification_status = 'verified' GROUP BY currency",
    ),
    duplicateGroups: findDuplicateGroups().length,
    pendingRows: pending,
    recentInvoices,
  };
}
