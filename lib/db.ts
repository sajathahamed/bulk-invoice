import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

export type SqlValue = string | number | bigint | null | Uint8Array;

export type Row = Record<string, SqlValue>;

type Stmt = {
  get(...params: SqlValue[]): Promise<Row | undefined>;
  all(...params: SqlValue[]): Promise<Row[]>;
  run(...params: SqlValue[]): Promise<void>;
};

type Db = {
  prepare(sql: string): Stmt;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: () => Promise<T>): Promise<T>;
};

const txStore = new AsyncLocalStorage<Db>();
const globalForDb = globalThis as unknown as { we4uDb?: Promise<Db> };

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export function dataDir(): string {
  return process.env.WE4U_DATA_DIR || path.join(process.cwd(), "data");
}

export function databaseUrl(): string | undefined {
  return process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL_NON_POOLING;
}

export function isVercel(): boolean {
  return process.env.VERCEL === "1";
}

export function databaseConfigured(): boolean {
  return Boolean(databaseUrl()) && (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32;
}

export async function getDb(): Promise<Db> {
  const current = txStore.getStore();
  if (current) return current;
  if (!globalForDb.we4uDb) globalForDb.we4uDb = openDatabase().catch((error) => {
    globalForDb.we4uDb = undefined;
    throw error;
  });
  return globalForDb.we4uDb;
}

export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  const db = await getDb();
  return db.transaction(fn);
}

function toPostgres(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => {
    index += 1;
    return `$${index}`;
  });
}

type SqliteHandle = {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: SqlValue[]): unknown;
    get(...params: SqlValue[]): Record<string, SqlValue> | undefined;
    all(...params: SqlValue[]): Record<string, SqlValue>[];
  };
};

class SqliteDatabase implements Db {
  constructor(private raw: SqliteHandle) {}

  prepare(sql: string): Stmt {
    const statement = this.raw.prepare(sql);
    return {
      get: (...params) => Promise.resolve(statement.get(...params) as Row | undefined),
      all: (...params) => Promise.resolve(statement.all(...params) as Row[]),
      run: (...params) => {
        statement.run(...params);
        return Promise.resolve();
      },
    };
  }

  exec(sql: string): Promise<void> {
    this.raw.exec(sql);
    return Promise.resolve();
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const result = await txStore.run(this, fn);
      this.raw.exec("COMMIT");
      return result;
    } catch (error) {
      try {
        this.raw.exec("ROLLBACK");
      } catch {
        /* already closed */
      }
      throw error;
    }
  }
}

class PostgresDatabase implements Db {
  constructor(
    private sql: postgres.Sql | postgres.TransactionSql,
    private root = false,
  ) {}

  prepare(sql: string): Stmt {
    const text = toPostgres(sql);
    const query = this.sql;
    return {
      async get(...params) {
        const rows = await query.unsafe(text, params as never[]);
        return (rows[0] as Row | undefined) ?? undefined;
      },
      async all(...params) {
        const rows = await query.unsafe(text, params as never[]);
        return [...rows] as Row[];
      },
      async run(...params) {
        await query.unsafe(text, params as never[]);
      },
    };
  }

  async exec(sql: string): Promise<void> {
    await this.sql.unsafe(sql);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.root) return txStore.run(this, fn);
    return (this.sql as postgres.Sql).begin(async (tx) => txStore.run(new PostgresDatabase(tx), fn));
  }
}

async function openDatabase(): Promise<Db> {
  const url = databaseUrl();
  if (url) {
    const sql = postgres(url, {
      max: 1,
      idle_timeout: 20,
      connect_timeout: 30,
      prepare: false,
      ssl: url.includes("localhost") ? false : "require",
    });
    const db = new PostgresDatabase(sql, true);
    await migratePostgres(db);
    return db;
  }
  if (isVercel()) {
    throw new DatabaseConfigError(
      "Add Postgres in the Vercel project Storage tab, set SESSION_SECRET to a random string of at least 32 characters, and redeploy.",
    );
  }
  const dir = dataDir();
  fs.mkdirSync(dir, { recursive: true });
  const { DatabaseSync } = await import("node:sqlite");
  const raw = new DatabaseSync(path.join(dir, "we4u.db"));
  raw.exec("PRAGMA foreign_keys = ON");
  raw.exec("PRAGMA journal_mode = WAL");
  const db = new SqliteDatabase(raw);
  await migrateSqlite(db);
  return db;
}

async function schemaVersion(db: Db): Promise<number> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY
    );
  `);
  const row = await db.prepare("SELECT MAX(version) AS v FROM schema_migrations").get();
  return row?.v == null ? 0 : Number(row.v);
}

async function migrateSqlite(db: Db) {
  const version = await schemaVersion(db);
  if (version < 1) {
    await db.exec(`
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
        ('monthly', 'Monthly subscription', '1 month', 1, 12000, 'LKR', 'Personal safety, identification and assistance subscription', '2026-01-01T00:00:00.000Z'),
        ('yearly', 'Yearly subscription', '1 year', 12, 400, 'USD', 'Personal safety, identification and assistance subscription', '2026-01-01T00:00:00.000Z'),
        ('2years', '2 Years subscription', '2 years', 24, 700, 'USD', 'Personal safety, identification and assistance subscription', '2026-01-01T00:00:00.000Z'),
        ('3years', '3 Years subscription', '3 years', 36, 1000, 'USD', 'Personal safety, identification and assistance subscription', '2026-01-01T00:00:00.000Z');
      INSERT INTO schema_migrations (version) VALUES (1);
      COMMIT;
    `);
  }
  if ((await schemaVersion(db)) < 2) {
    await db.exec(`
      BEGIN;
      CREATE TABLE company_assets (
        name TEXT PRIMARY KEY,
        mime TEXT NOT NULL,
        content TEXT NOT NULL
      );
      INSERT INTO schema_migrations (version) VALUES (2);
      COMMIT;
    `);
  }
}

const POSTGRES_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (LOWER(username))`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS packages (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    duration_label TEXT NOT NULL,
    duration_months INTEGER NOT NULL,
    list_price_cents INTEGER NOT NULL CHECK (list_price_cents > 0),
    list_currency TEXT NOT NULL CHECK (list_currency IN ('LKR', 'USD')),
    description TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL,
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
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS customers_customer_id_lower ON customers (LOWER(customer_id))`,
  `CREATE TABLE IF NOT EXISTS invoices (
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
  )`,
  `CREATE TABLE IF NOT EXISTS counters (
    name TEXT PRIMARY KEY,
    value INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    username TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS company_assets (
    name TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    content TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(verification_status)`,
  `CREATE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile)`,
  `CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email)`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_row_id)`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status)`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_payment_date ON invoices(payment_date)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `INSERT INTO counters (name, value) VALUES ('invoice', 0) ON CONFLICT (name) DO NOTHING`,
  `INSERT INTO packages (code, name, duration_label, duration_months, list_price_cents, list_currency, description, updated_at) VALUES
    ('monthly', 'Monthly subscription', '1 month', 1, 12000, 'LKR', 'Personal safety, identification and assistance subscription', '2026-01-01T00:00:00.000Z'),
    ('yearly', 'Yearly subscription', '1 year', 12, 400, 'USD', 'Personal safety, identification and assistance subscription', '2026-01-01T00:00:00.000Z'),
    ('2years', '2 Years subscription', '2 years', 24, 700, 'USD', 'Personal safety, identification and assistance subscription', '2026-01-01T00:00:00.000Z'),
    ('3years', '3 Years subscription', '3 years', 36, 1000, 'USD', 'Personal safety, identification and assistance subscription', '2026-01-01T00:00:00.000Z')
    ON CONFLICT (code) DO NOTHING`,
  `INSERT INTO schema_migrations (version) VALUES (2) ON CONFLICT (version) DO NOTHING`,
];

async function migratePostgres(db: Db) {
  const version = await schemaVersion(db);
  if (version >= 2) return;
  for (const statement of POSTGRES_STATEMENTS) {
    await db.exec(statement);
  }
}

export function asString(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string") throw new Error(`Missing text column ${key}`);
  return value;
}

export function asStringOrNull(row: Row, key: string): string | null {
  const value = row[key];
  if (value == null) return null;
  if (typeof value !== "string") throw new Error(`Missing text column ${key}`);
  return value;
}

export function asNumber(row: Row, key: string): number {
  const value = row[key];
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  throw new Error(`Missing number column ${key}`);
}
