import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const globalForDb = globalThis as unknown as { we4uDb?: DatabaseSync };

export function dataDir(): string {
  return process.env.WE4U_DATA_DIR || path.join(process.cwd(), "data");
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY
    );
  `);
  const current = db.prepare("SELECT MAX(version) AS v FROM schema_migrations").get() as
    | { v: number | bigint | null }
    | undefined;
  const version = current?.v == null ? 0 : Number(current.v);
  if (version >= 1) return;

  db.exec(`
    BEGIN;
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE packages (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      duration_label TEXT NOT NULL,
      duration_months INTEGER NOT NULL,
      list_price_cents INTEGER NOT NULL CHECK (list_price_cents > 0),
      list_currency TEXT NOT NULL CHECK (list_currency IN ('LKR', 'USD')),
      description TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE customers (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
      full_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL,
      subscription_code TEXT NOT NULL REFERENCES packages(code),
      payment_date TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      currency TEXT NOT NULL CHECK (currency IN ('LKR', 'USD')),
      payment_method TEXT NOT NULL,
      payment_reference TEXT NOT NULL,
      verification_status TEXT NOT NULL CHECK (verification_status IN ('pending', 'verified', 'rejected')),
      verification_note TEXT,
      verified_at TEXT,
      verified_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      created_by TEXT REFERENCES users(id)
    );

    CREATE TABLE invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      customer_row_id TEXT NOT NULL REFERENCES customers(id),
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL,
      subscription_code TEXT NOT NULL,
      subscription_name TEXT NOT NULL,
      duration_label TEXT NOT NULL,
      description TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      currency TEXT NOT NULL CHECK (currency IN ('LKR', 'USD')),
      payment_method TEXT NOT NULL,
      payment_reference TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      verified_at TEXT,
      document_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('issued', 'void')),
      void_reason TEXT,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id)
    );

    CREATE TABLE counters (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL
    );

    CREATE TABLE audit_log (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      username TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX idx_customers_status ON customers(verification_status);
    CREATE INDEX idx_customers_mobile ON customers(mobile);
    CREATE INDEX idx_customers_email ON customers(email);
    CREATE INDEX idx_invoices_customer ON invoices(customer_row_id);
    CREATE INDEX idx_invoices_status ON invoices(status);
    CREATE INDEX idx_invoices_payment_date ON invoices(payment_date);
    CREATE INDEX idx_audit_created ON audit_log(created_at);
    CREATE INDEX idx_sessions_user ON sessions(user_id);

    INSERT INTO counters (name, value) VALUES ('invoice', 0);

    INSERT INTO packages (code, name, duration_label, duration_months, list_price_cents, list_currency, description, updated_at) VALUES
      ('monthly', 'Monthly subscription', '1 month', 1, 12000, 'LKR', 'Personal safety, identification and assistance subscription', datetime('now')),
      ('yearly', 'Yearly subscription', '1 year', 12, 400, 'USD', 'Personal safety, identification and assistance subscription', datetime('now')),
      ('2years', '2 Years subscription', '2 years', 24, 700, 'USD', 'Personal safety, identification and assistance subscription', datetime('now')),
      ('3years', '3 Years subscription', '3 years', 36, 1000, 'USD', 'Personal safety, identification and assistance subscription', datetime('now'));

    INSERT INTO schema_migrations (version) VALUES (1);
    COMMIT;
  `);
}

export function getDb(): DatabaseSync {
  if (!globalForDb.we4uDb) {
    const dir = dataDir();
    fs.mkdirSync(dir, { recursive: true });
    const db = new DatabaseSync(path.join(dir, "we4u.db"));
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("PRAGMA journal_mode = WAL");
    migrate(db);
    globalForDb.we4uDb = db;
  }
  return globalForDb.we4uDb;
}

export function asString(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== "string") throw new Error(`Missing text column ${key}`);
  return value;
}

export function asStringOrNull(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  if (value == null) return null;
  if (typeof value !== "string") throw new Error(`Missing text column ${key}`);
  return value;
}

export function asNumber(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  throw new Error(`Missing number column ${key}`);
}
