import bcrypt from "bcryptjs";
import { MAX_BULK } from "@/lib/company";
import { cleanLine, parseAmountToCents, validateCustomer } from "@/lib/customer-rules";
import { todayInColombo } from "@/lib/format";
import { HttpError } from "@/lib/http-error";
import type {
  AuditEntry,
  AuthUser,
  Currency,
  CustomerInput,
  CustomerRecord,
  DuplicateGroup,
  DuplicateHit,
  InvoiceRecord,
  PackageRecord,
  VerificationStatus,
} from "@/lib/types";

const SESSION_KEY = "we4u.browser.session";
const SESSION_HOURS = 12;
const DUMMY_HASH = "$2a$12$abcdefghijklmnopqrstuuV9o0yq1Qe2e1Qe2e1Qe2e1Qe2e1Qe2e";

type UserRow = { id: string; username: string; passwordHash: string; displayName: string; createdAt: string };
type SessionRow = { id: string; userId: string; expiresAt: string };
type StoredCustomer = CustomerRecord & { verifiedBy: string | null };

type State = {
  users: UserRow[];
  sessions: SessionRow[];
  packages: PackageRecord[];
  customers: StoredCustomer[];
  invoices: InvoiceRecord[];
  counter: number;
  audit: AuditEntry[];
  logo: { mime: string; content: string } | null;
};

const attempts = new Map<string, { count: number; reset: number }>();
let queue: Promise<unknown> = Promise.resolve();

function seedPackages(): PackageRecord[] {
  const updatedAt = "2026-01-01T00:00:00.000Z";
  const description = "Personal safety, identification and assistance subscription";
  return [
    { code: "monthly", name: "Monthly subscription", durationLabel: "1 month", durationMonths: 1, listPriceCents: 12000, listCurrency: "LKR", description, updatedAt },
    { code: "yearly", name: "Yearly subscription", durationLabel: "1 year", durationMonths: 12, listPriceCents: 400, listCurrency: "USD", description, updatedAt },
    { code: "2years", name: "2 Years subscription", durationLabel: "2 years", durationMonths: 24, listPriceCents: 700, listCurrency: "USD", description, updatedAt },
    { code: "3years", name: "3 Years subscription", durationLabel: "3 years", durationMonths: 36, listPriceCents: 1000, listCurrency: "USD", description, updatedAt },
  ];
}

function emptyState(): State {
  return { users: [], sessions: [], packages: seedPackages(), customers: [], invoices: [], counter: 0, audit: [], logo: null };
}

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("we4u-browser", 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("kv")) database.createObjectStore("kv");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readState(): Promise<State> {
  const database = await db();
  const state = await new Promise<State | undefined>((resolve, reject) => {
    const tx = database.transaction("kv", "readonly");
    const request = tx.objectStore("kv").get("state");
    request.onsuccess = () => resolve(request.result as State | undefined);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return state ?? emptyState();
}

async function writeState(state: State): Promise<void> {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("kv", "readwrite");
    tx.objectStore("kv").put(state, "state");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  database.close();
  window.dispatchEvent(new Event("we4u-data"));
}

function withState<T>(fn: (state: State) => Promise<T> | T, persist = true): Promise<T> {
  const run = queue.then(async () => {
    const state = await readState();
    const result = await fn(state);
    if (persist) await writeState(state);
    return result;
  });
  queue = run.then(() => undefined, () => undefined);
  return run;
}

function digits(mobile: string): string {
  return mobile.replace(/\D/g, "");
}

function nameOf(state: State, userId: string | null): string | null {
  if (!userId) return null;
  return state.users.find((user) => user.id === userId)?.displayName ?? null;
}

function publicCustomer(customer: StoredCustomer, state: State): CustomerRecord {
  return { ...customer, verifiedByName: nameOf(state, customer.verifiedBy) };
}

function issuedNumber(state: State, customerId: string): string | null {
  return state.invoices.find((invoice) => invoice.customerRowId === customerId && invoice.status === "issued")?.invoiceNumber ?? null;
}

function duplicateHits(state: State, input: CustomerInput, excludeId?: string): DuplicateHit[] {
  const hits: DuplicateHit[] = [];
  const mobileKey = digits(input.mobile);
  const emailKey = input.email.toLowerCase();
  for (const row of state.customers) {
    if (excludeId && row.id === excludeId) continue;
    const hit = { id: row.id, customerId: row.customerId, fullName: row.fullName, mobile: row.mobile, email: row.email };
    if (row.customerId.toLowerCase() === input.customerId.toLowerCase()) {
      hits.push({ ...hit, reason: "Same customer ID" });
      continue;
    }
    if (mobileKey && digits(row.mobile) === mobileKey) hits.push({ ...hit, reason: "Same mobile number" });
    else if (row.email.toLowerCase() === emailKey) hits.push({ ...hit, reason: "Same email address" });
  }
  return hits;
}

function currentUser(state: State): AuthUser | null {
  const sessionId = localStorage.getItem(SESSION_KEY);
  if (!sessionId) return null;
  const session = state.sessions.find((item) => item.id === sessionId);
  if (!session || session.expiresAt < new Date().toISOString()) return null;
  const user = state.users.find((item) => item.id === session.userId);
  if (!user) return null;
  return { id: user.id, username: user.username, displayName: user.displayName, sessionId };
}

function requireActor(state: State): AuthUser {
  const user = currentUser(state);
  if (!user) throw new HttpError(401, "Sign in required.");
  return user;
}

function audit(state: State, actor: { id: string; username: string }, action: string, entityType: string, entityId: string | null, summary: string) {
  state.audit.unshift({
    id: crypto.randomUUID(),
    username: actor.username,
    action,
    entityType,
    entityId,
    summary,
    createdAt: new Date().toISOString(),
  });
}

function startSession(state: State, userId: string): void {
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000).toISOString();
  state.sessions.push({ id, userId, expiresAt });
  localStorage.setItem(SESSION_KEY, id);
}

function assertPassword(password: string) {
  if (password.length < 10 || password.length > 72) throw new HttpError(400, "Use a password of 10 to 72 characters.");
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new HttpError(400, "Use a password with at least one letter and one number.");
  }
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

export function browserLogoUrl(stateLogo: State["logo"]): string | null {
  if (!stateLogo) return null;
  return `data:${stateLogo.mime};base64,${stateLogo.content}`;
}

export async function browserGate(): Promise<{ user: AuthUser | null; hasUsers: boolean; logoUrl: string | null }> {
  const state = await readState();
  return { user: currentUser(state), hasUsers: state.users.length > 0, logoUrl: browserLogoUrl(state.logo) };
}

export async function browserDashboard() {
  const state = await readState();
  const issued = state.invoices.filter((invoice) => invoice.status === "issued");
  const money = (rows: { currency: Currency; amountCents: number }[]) => {
    const map = new Map<Currency, { currency: Currency; cents: number; count: number }>();
    for (const row of rows) {
      const current = map.get(row.currency) ?? { currency: row.currency, cents: 0, count: 0 };
      current.cents += row.amountCents;
      current.count += 1;
      map.set(row.currency, current);
    }
    return [...map.values()];
  };
  const groups = duplicateGroups(state);
  return {
    customers: state.customers.length,
    invoices: issued.length,
    verified: state.customers.filter((customer) => customer.verificationStatus === "verified").length,
    pending: state.customers.filter((customer) => customer.verificationStatus === "pending").length,
    packages: state.packages.map((pkg) => ({
      ...pkg,
      customers: state.customers.filter((customer) => customer.subscriptionCode === pkg.code).length,
    })),
    invoiceTotals: money(issued),
    verifiedTotals: money(state.customers.filter((customer) => customer.verificationStatus === "verified")),
    duplicateGroups: groups.length,
    pendingRows: state.customers
      .filter((customer) => customer.verificationStatus === "pending")
      .slice(0, 6),
    recentInvoices: [...state.invoices].slice(0, 6),
  };
}

function duplicateGroups(state: State): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const byMobile = new Map<string, StoredCustomer[]>();
  const byEmail = new Map<string, StoredCustomer[]>();
  for (const row of state.customers) {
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
        customers: list.map((row) => ({ id: row.id, customerId: row.customerId, fullName: row.fullName, mobile: row.mobile, email: row.email, reason: "Same mobile number" })),
      });
    }
  }
  for (const list of byEmail.values()) {
    if (list.length > 1) {
      groups.push({
        kind: "email",
        label: `Email ${list[0].email}`,
        customers: list.map((row) => ({ id: row.id, customerId: row.customerId, fullName: row.fullName, mobile: row.mobile, email: row.email, reason: "Same email address" })),
      });
    }
  }
  return groups;
}

export async function browserCustomers(options: { q?: string; status?: string; packageCode?: string; page: number; pageSize: number }) {
  const state = await readState();
  const q = options.q?.trim().toLowerCase() ?? "";
  const qDigits = q.replace(/\D/g, "");
  let rows = state.customers.filter((customer) => {
    if (options.status && customer.verificationStatus !== options.status) return false;
    if (options.packageCode && customer.subscriptionCode !== options.packageCode) return false;
    if (!q) return true;
    const hay = `${customer.customerId} ${customer.fullName} ${customer.mobile}`.toLowerCase();
    return hay.includes(q) || (qDigits.length > 0 && digits(customer.mobile).includes(qDigits));
  });
  rows = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const total = rows.length;
  const start = (options.page - 1) * options.pageSize;
  const duplicateIds = new Set<string>();
  for (const group of duplicateGroups(state)) for (const customer of group.customers) duplicateIds.add(customer.id);
  return {
    rows: rows.slice(start, start + options.pageSize).map((row) => publicCustomer(row, state)),
    total,
    packages: state.packages,
    duplicates: duplicateGroups(state),
    duplicateIds,
  };
}

export async function browserCustomer(id: string) {
  const state = await readState();
  const customer = state.customers.find((item) => item.id === id);
  if (!customer) return null;
  return {
    customer: publicCustomer(customer, state),
    packages: state.packages,
    issued: issuedNumber(state, id),
    invoices: state.invoices.filter((invoice) => invoice.customerRowId === id),
    duplicates: duplicateHits(state, customer, id).filter((hit) => hit.reason !== "Same customer ID"),
  };
}

export async function browserPackages() {
  const state = await readState();
  return state.packages;
}

export async function browserInvoices() {
  const state = await readState();
  return state.invoices;
}

export async function browserInvoice(id: string) {
  const state = await readState();
  return state.invoices.find((invoice) => invoice.id === id) ?? null;
}

export async function browserInvoiceable() {
  const state = await readState();
  return {
    customers: state.customers
      .filter((customer) => customer.verificationStatus === "verified" && !issuedNumber(state, customer.id))
      .sort((a, b) => a.customerId.toLowerCase().localeCompare(b.customerId.toLowerCase()))
      .map((row) => publicCustomer(row, state)),
    packages: state.packages,
  };
}

export async function browserHnb(filters: { from?: string; to?: string; currency?: string }) {
  const state = await readState();
  return state.invoices.filter((invoice) => {
    if (invoice.status !== "issued") return false;
    if (filters.from && invoice.paymentDate < filters.from) return false;
    if (filters.to && invoice.paymentDate > filters.to) return false;
    if ((filters.currency === "LKR" || filters.currency === "USD") && invoice.currency !== filters.currency) return false;
    return true;
  });
}

export async function browserAudit(page: number, pageSize: number) {
  const state = await readState();
  const start = (page - 1) * pageSize;
  return { rows: state.audit.slice(start, start + pageSize), total: state.audit.length };
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function fail(error: unknown) {
  if (error instanceof HttpError) return json({ error: error.message, ...(error.details ?? {}) }, error.status);
  console.error(error);
  return json({ error: "Something went wrong while processing the request." }, 500);
}

function file(bytes: Uint8Array, type: string, filename: string) {
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

async function setup(state: State, body: unknown) {
  if (state.users.length) throw new HttpError(403, "An administrator account already exists.");
  const input = body as { username?: unknown; password?: unknown; displayName?: unknown };
  const username = String(input.username ?? "").trim();
  const displayName = String(input.displayName ?? "").trim().replace(/\s+/g, " ");
  const password = String(input.password ?? "");
  if (!/^[A-Za-z][A-Za-z0-9._]{2,31}$/.test(username)) {
    throw new HttpError(400, "Username must be 3 to 32 characters and start with a letter.");
  }
  assertPassword(password);
  if (displayName.length < 2 || displayName.length > 80) throw new HttpError(400, "Enter the administrator's name.");
  const id = crypto.randomUUID();
  state.users.push({ id, username, passwordHash: await bcrypt.hash(password, 12), displayName, createdAt: new Date().toISOString() });
  audit(state, { id, username }, "auth.setup", "user", id, `Created the administrator account ${username}.`);
  startSession(state, id);
}

async function login(state: State, body: unknown) {
  const input = body as { username?: unknown; password?: unknown };
  const username = String(input.username ?? "").trim();
  const password = String(input.password ?? "");
  const key = username.toLowerCase() || "blank";
  const entry = attempts.get(key);
  if (entry && entry.reset > Date.now() && entry.count >= 8) {
    throw new HttpError(429, "Too many sign-in attempts. Wait 15 minutes and try again.");
  }
  const row = state.users.find((user) => user.username.toLowerCase() === username.toLowerCase());
  const match = await bcrypt.compare(password, row?.passwordHash ?? DUMMY_HASH).catch(() => false);
  if (!row || !match) {
    const now = Date.now();
    const current = attempts.get(key);
    if (!current || current.reset < now) attempts.set(key, { count: 1, reset: now + 15 * 60 * 1000 });
    else current.count += 1;
    throw new HttpError(401, "The username or password is incorrect.");
  }
  attempts.delete(key);
  audit(state, row, "auth.login", "user", row.id, `Signed in as ${row.username}.`);
  startSession(state, row.id);
}

function saveCustomer(state: State, actor: AuthUser, value: CustomerInput, recordAudit = true): string {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  state.customers.unshift({
    ...value,
    id,
    verificationStatus: "pending",
    verificationNote: null,
    verifiedAt: null,
    verifiedBy: null,
    verifiedByName: null,
    createdAt: now,
    updatedAt: now,
  });
  if (recordAudit) {
    audit(state, actor, "customer.create", "customer", id, `Added customer ${value.customerId} as pending verification.`);
  }
  return id;
}

async function mutateCustomer(state: State, id: string, body: unknown, create: boolean) {
  const actor = requireActor(state);
  const input = (body ?? {}) as Record<string, unknown>;
  const existing = state.customers.find((customer) => customer.id === id);
  if (!create && !existing) throw new HttpError(404, "Customer not found.");
  const parsed = validateCustomer(
    create
      ? input
      : {
          customerId: input.customerId ?? existing!.customerId,
          fullName: input.fullName,
          mobile: input.mobile,
          email: input.email,
          subscriptionCode: input.subscriptionCode,
          paymentDate: input.paymentDate,
          amount: input.amount,
          currency: input.currency,
          paymentMethod: input.paymentMethod,
          paymentReference: input.paymentReference,
        },
    state.packages,
  );
  if (!parsed.value) throw new HttpError(400, parsed.errors[0] ?? "Customer details are incomplete.");
  const taken = state.customers.some(
    (customer) => customer.id !== id && customer.customerId.toLowerCase() === parsed.value!.customerId.toLowerCase(),
  );
  if (taken) throw new HttpError(409, `Customer ID ${parsed.value.customerId} already exists.`);
  const duplicates = duplicateHits(state, parsed.value, create ? undefined : id).filter((hit) => hit.reason !== "Same customer ID" || !create);
  const relevant = create ? duplicates.filter((hit) => hit.reason !== "Same customer ID") : duplicates;
  if (relevant.length && input.acknowledgeDuplicates !== true) {
    throw new HttpError(409, "Possible duplicate customer records.", { duplicates: relevant });
  }
  if (create) return saveCustomer(state, actor, parsed.value);
  const changed = paymentChanged(existing!, parsed.value);
  const issued = issuedNumber(state, id);
  if (issued && changed) {
    throw new HttpError(409, `Payment details are locked because invoice ${issued} is issued. Void that invoice before correcting the payment.`);
  }
  const now = new Date().toISOString();
  const index = state.customers.findIndex((customer) => customer.id === id);
  state.customers[index] = {
    ...existing!,
    ...parsed.value,
    verificationStatus: changed ? "pending" : existing!.verificationStatus,
    verificationNote: changed ? null : existing!.verificationNote,
    verifiedAt: changed ? null : existing!.verifiedAt,
    verifiedBy: changed ? null : existing!.verifiedBy,
    updatedAt: now,
  };
  audit(
    state,
    actor,
    "customer.update",
    "customer",
    id,
    changed
      ? `Updated customer ${parsed.value.customerId}. Payment details changed, so verification returned to pending.`
      : `Updated customer ${parsed.value.customerId}. Payment details were not changed.`,
  );
  return id;
}

function assess(state: State, customer: StoredCustomer | undefined, missingId: string) {
  if (!customer) {
    return { blocked: { customerRowId: missingId, customerId: "Unknown", customerName: "Unknown record", reasons: ["Customer record was not found."] } };
  }
  const parsed = validateCustomer({ ...customer, amount: (customer.amountCents / 100).toFixed(2) }, state.packages);
  const reasons = [...parsed.errors];
  if (customer.verificationStatus !== "verified") {
    reasons.push("Payment is not verified. An administrator must verify the actual payment before an invoice can be generated.");
  }
  const issued = issuedNumber(state, customer.id);
  if (issued) reasons.push(`Issued invoice ${issued} already exists.`);
  const pkg = state.packages.find((item) => item.code === customer.subscriptionCode);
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

export async function handleBrowserApi(url: string, init?: RequestInit): Promise<Response> {
  try {
    const parsed = new URL(url, "http://browser.local");
    const path = parsed.pathname;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = async () => {
      if (!init?.body) return {};
      if (typeof init.body === "string") return JSON.parse(init.body) as unknown;
      return {};
    };
    if (path === "/api/setup" && method === "POST") {
      await withState((state) => setup(state, bodySync(init)));
      return json({ ok: true });
    }
    if (path === "/api/auth/login" && method === "POST") {
      await withState((state) => login(state, bodySync(init)));
      return json({ ok: true });
    }
    if (path === "/api/auth/logout" && method === "POST") {
      await withState((state) => {
        const user = currentUser(state);
        if (user) {
          state.sessions = state.sessions.filter((session) => session.id !== user.sessionId);
          audit(state, user, "auth.logout", "user", user.id, `Signed out ${user.username}.`);
        }
        localStorage.removeItem(SESSION_KEY);
      });
      return json({ ok: true });
    }
    if (path === "/api/account/password" && method === "POST") {
      await withState(async (state) => {
        const user = requireActor(state);
        const input = bodySync(init) as { currentPassword?: unknown; newPassword?: unknown };
        const next = String(input.newPassword ?? "");
        assertPassword(next);
        const row = state.users.find((item) => item.id === user.id);
        if (!row || !(await bcrypt.compare(String(input.currentPassword ?? ""), row.passwordHash))) {
          throw new HttpError(400, "The current password is incorrect.");
        }
        row.passwordHash = await bcrypt.hash(next, 12);
        state.sessions = state.sessions.filter((session) => session.userId !== user.id);
        audit(state, user, "auth.password", "user", user.id, "Changed the administrator password.");
        startSession(state, user.id);
      });
      return json({ ok: true });
    }
    if (path === "/api/branding/logo" && method === "GET") {
      const state = await readState();
      requireActor(state);
      if (!state.logo) return json({ error: "No logo has been uploaded." }, 404);
      const bytes = Uint8Array.from(atob(state.logo.content), (char) => char.charCodeAt(0));
      return new Response(bytes as BodyInit, { headers: { "Content-Type": state.logo.mime, "Cache-Control": "no-store" } });
    }
    if (path === "/api/branding/logo" && method === "POST") {
      const form = init?.body instanceof FormData ? init.body : null;
      const file = form?.get("logo") ?? form?.get("file");
      if (!(file instanceof File)) return json({ error: "Choose a PNG or JPG logo." }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer());
      await withState((state) => {
        const actor = requireActor(state);
        if (bytes.length === 0 || bytes.length > 1024 * 1024) throw new HttpError(400, "Upload a PNG or JPG logo of 1 MB or less.");
        const png = bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50;
        const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        if (!png && !jpg) throw new HttpError(400, "Upload a PNG or JPG logo.");
        let binary = "";
        bytes.forEach((value) => {
          binary += String.fromCharCode(value);
        });
        state.logo = { mime: png ? "image/png" : "image/jpeg", content: btoa(binary) };
        audit(state, actor, "branding.logo", "company", "logo", "Updated the company logo used on invoices.");
      });
      return json({ ok: true });
    }
    if (path === "/api/customers" && method === "POST") {
      const id = await withState((state) => mutateCustomer(state, "", bodySync(init), true));
      return json({ id });
    }
    const customerMatch = path.match(/^\/api\/customers\/([^/]+)$/);
    if (customerMatch && method === "PATCH") {
      const id = await withState((state) => mutateCustomer(state, customerMatch[1], bodySync(init), false));
      return json({ id });
    }
    if (customerMatch && method === "DELETE") {
      await withState((state) => {
        const actor = requireActor(state);
        const existing = state.customers.find((customer) => customer.id === customerMatch[1]);
        if (!existing) throw new HttpError(404, "Customer not found.");
        const confirmId = cleanLine((bodySync(init) as { confirmCustomerId?: unknown }).confirmCustomerId, 40);
        if (confirmId !== existing.customerId) throw new HttpError(400, "Type the customer ID to confirm removal.");
        if (state.invoices.some((invoice) => invoice.customerRowId === existing.id)) {
          throw new HttpError(409, "This customer has invoice history and cannot be removed.");
        }
        state.customers = state.customers.filter((customer) => customer.id !== existing.id);
        audit(state, actor, "customer.delete", "customer", existing.id, `Removed customer ${existing.customerId} before any invoice was issued.`);
      });
      return json({ ok: true });
    }
    const verifyMatch = path.match(/^\/api\/customers\/([^/]+)\/verify$/);
    if (verifyMatch && method === "POST") {
      await withState((state) => {
        const actor = requireActor(state);
        const existing = state.customers.find((customer) => customer.id === verifyMatch[1]);
        if (!existing) throw new HttpError(404, "Customer not found.");
        const input = bodySync(init) as { action?: unknown; confirm?: unknown; note?: unknown };
        const note = cleanLine(input.note, 300);
        const issued = issuedNumber(state, existing.id);
        const now = new Date().toISOString();
        if (input.action === "verify") {
          if (input.confirm !== true) {
            throw new HttpError(400, "Confirm that the payment date, amount, currency, method and reference match the records.");
          }
          const parsed = validateCustomer({ ...existing, amount: (existing.amountCents / 100).toFixed(2) }, state.packages);
          if (!parsed.value) throw new HttpError(400, parsed.errors[0] ?? "This record is incomplete and cannot be verified.");
          existing.verificationStatus = "verified" satisfies VerificationStatus;
          existing.verificationNote = note || null;
          existing.verifiedAt = now;
          existing.verifiedBy = actor.id;
          existing.updatedAt = now;
          audit(state, actor, "customer.verify", "customer", existing.id, `Verified the recorded payment for customer ${existing.customerId}.`);
          return;
        }
        if (input.action === "reject" || input.action === "revoke") {
          if (issued) {
            throw new HttpError(409, `Invoice ${issued} is issued. Void it before ${input.action === "reject" ? "rejecting this payment" : "returning this payment to pending"}.`);
          }
          if (input.action === "reject" && note.length < 5) throw new HttpError(400, "Enter a short reason for rejecting this record.");
          if (input.action === "revoke" && note.length < 8) throw new HttpError(400, "Enter why this verification is being withdrawn.");
          existing.verificationStatus = input.action === "reject" ? "rejected" : "pending";
          existing.verificationNote = note;
          existing.verifiedAt = null;
          existing.verifiedBy = null;
          existing.updatedAt = now;
          audit(
            state,
            actor,
            input.action === "reject" ? "customer.reject" : "customer.revoke",
            "customer",
            existing.id,
            input.action === "reject"
              ? `Rejected customer ${existing.customerId}. ${note}`
              : `Returned customer ${existing.customerId} to pending verification. ${note}`,
          );
          return;
        }
        throw new HttpError(400, "Choose verify, reject or revoke.");
      });
      return json({ ok: true });
    }
    if (path === "/api/customers/import" && method === "POST") {
      const form = init?.body instanceof FormData ? init.body : null;
      const upload = form?.get("file");
      if (!(upload instanceof File)) return json({ error: "Choose an Excel or CSV file." }, 400);
      const result = await importFile(upload);
      return json(result);
    }
    if (path === "/api/customers/template" && method === "GET") {
      const state = await readState();
      requireActor(state);
      if (parsed.searchParams.get("format") === "csv") {
        const { csvTemplate } = await import("@/lib/spreadsheet");
        return file(new TextEncoder().encode(csvTemplate()), "text/csv; charset=utf-8", "WE4U-customer-template.csv");
      }
      const { buildTemplateWorkbook } = await import("@/lib/spreadsheet");
      return file(await buildTemplateWorkbook(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "WE4U-customer-template.xlsx");
    }
    const packageMatch = path.match(/^\/api\/packages\/([^/]+)$/);
    if (packageMatch && method === "PATCH") {
      await withState((state) => {
        const actor = requireActor(state);
        const existing = state.packages.find((pkg) => pkg.code === packageMatch[1]);
        if (!existing) throw new HttpError(404, "Subscription package not found.");
        const input = bodySync(init) as { listPrice?: unknown; listCurrency?: unknown; description?: unknown };
        const cents = parseAmountToCents(input.listPrice);
        const currency = cleanLine(input.listCurrency, 8).toUpperCase();
        const description = cleanLine(input.description, 240);
        if (cents == null) throw new HttpError(400, "Enter a list price greater than zero, with at most two decimal places.");
        if (currency !== "LKR" && currency !== "USD") throw new HttpError(400, "List price currency must be LKR or USD.");
        if (description.length < 10) throw new HttpError(400, "Enter the service description used on invoices.");
        existing.listPriceCents = cents;
        existing.listCurrency = currency as Currency;
        existing.description = description;
        existing.updatedAt = new Date().toISOString();
        audit(state, actor, "package.update", "package", existing.code, `Updated the list price for ${existing.name}. Recorded customer payments and issued invoices were not changed.`);
      });
      return json({ ok: true });
    }
    if (path === "/api/invoices/preview" && method === "POST") {
      const state = await readState();
      requireActor(state);
      const ids = assertIds((bodySync(init) as { ids?: unknown }).ids);
      const ready = [];
      const blocked = [];
      for (const id of ids) {
        const result = assess(state, state.customers.find((customer) => customer.id === id), id);
        if (result.preview) ready.push(result.preview);
        if (result.blocked) blocked.push(result.blocked);
      }
      return json({ ready, blocked });
    }
    if (path === "/api/invoices/generate" && method === "POST") {
      const payload = await withState((state) => {
        const actor = requireActor(state);
        const ids = assertIds((bodySync(init) as { ids?: unknown }).ids);
        const ready = [];
        const blocked = [];
        for (const id of ids) {
          const result = assess(state, state.customers.find((customer) => customer.id === id), id);
          if (result.preview) ready.push(result.preview);
          if (result.blocked) blocked.push(result.blocked);
        }
        if (ready.length === 0) throw new HttpError(400, "No selected record is ready for an invoice.", { invoices: [], blocked });
        const created = [];
        const documentDate = todayInColombo();
        for (const snapshot of ready) {
          const again = assess(state, state.customers.find((customer) => customer.id === snapshot.customerRowId), snapshot.customerRowId);
          if (!again.preview) {
            if (again.blocked) blocked.push(again.blocked);
            continue;
          }
          state.counter += 1;
          const invoiceNumber = `WE4U-${String(state.counter).padStart(6, "0")}`;
          const id = crypto.randomUUID();
          const customer = state.customers.find((item) => item.id === snapshot.customerRowId);
          const invoice: InvoiceRecord = {
            id,
            invoiceNumber,
            customerRowId: snapshot.customerRowId,
            customerId: snapshot.customerId,
            customerName: snapshot.customerName,
            mobile: snapshot.mobile,
            email: snapshot.email,
            subscriptionCode: customer?.subscriptionCode ?? "",
            subscriptionName: snapshot.subscriptionName,
            durationLabel: snapshot.durationLabel,
            description: snapshot.description,
            paymentDate: snapshot.paymentDate,
            amountCents: snapshot.amountCents,
            currency: snapshot.currency,
            paymentMethod: snapshot.paymentMethod,
            paymentReference: snapshot.paymentReference,
            verificationStatus: "Verified",
            verifiedAt: snapshot.verifiedAt,
            documentDate,
            status: "issued",
            voidReason: null,
            createdAt: new Date().toISOString(),
            createdByName: actor.displayName,
          };
          state.invoices.unshift(invoice);
          audit(state, actor, "invoice.create", "invoice", id, `Issued reconstructed invoice ${invoiceNumber} for customer ${snapshot.customerId} using the verified payment amount.`);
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
        if (created.length === 0) throw new HttpError(400, "No selected record is ready for an invoice.", { invoices: [], blocked });
        return { invoices: created, blocked };
      });
      return json(payload);
    }
    const voidMatch = path.match(/^\/api\/invoices\/([^/]+)\/void$/);
    if (voidMatch && method === "POST") {
      await withState((state) => {
        const actor = requireActor(state);
        const invoice = state.invoices.find((item) => item.id === voidMatch[1]);
        if (!invoice) throw new HttpError(404, "Invoice not found.");
        if (invoice.status !== "issued") throw new HttpError(400, "This invoice is already void.");
        const reason = String((bodySync(init) as { reason?: unknown }).reason ?? "").replace(/\s+/g, " ").trim();
        if (reason.length < 8 || reason.length > 300) throw new HttpError(400, "Enter a reason of at least 8 characters.");
        invoice.status = "void";
        invoice.voidReason = reason;
        audit(state, actor, "invoice.void", "invoice", invoice.id, `Voided invoice ${invoice.invoiceNumber}. ${reason}`);
      });
      return json({ ok: true });
    }
    const pdfMatch = path.match(/^\/api\/invoices\/([^/]+)\/pdf$/);
    if (pdfMatch && method === "GET") {
      const state = await readState();
      requireActor(state);
      const invoice = state.invoices.find((item) => item.id === pdfMatch[1]);
      if (!invoice) return json({ error: "Invoice not found." }, 404);
      const { renderBrowserPdf } = await import("@/lib/pdf-browser");
      const logo = state.logo
        ? { bytes: Uint8Array.from(atob(state.logo.content), (char) => char.charCodeAt(0)), mime: state.logo.mime }
        : null;
      const bytes = await renderBrowserPdf(invoice, logo);
      return file(bytes, "application/pdf", `${invoice.invoiceNumber}.pdf`);
    }
    if (path === "/api/invoices/zip" && method === "POST") {
      const state = await readState();
      requireActor(state);
      const ids = [...new Set(((bodySync(init) as { ids?: string[] }).ids ?? []).map(String))];
      if (ids.length === 0 || ids.length > MAX_BULK) throw new HttpError(400, `Choose between 1 and ${MAX_BULK} invoices.`);
      const invoices = ids.map((id) => state.invoices.find((invoice) => invoice.id === id));
      if (invoices.some((invoice) => !invoice)) throw new HttpError(404, "One or more invoices were not found.");
      const JSZip = (await import("jszip")).default;
      const { renderBrowserPdf } = await import("@/lib/pdf-browser");
      const logo = state.logo
        ? { bytes: Uint8Array.from(atob(state.logo.content), (char) => char.charCodeAt(0)), mime: state.logo.mime }
        : null;
      const zip = new JSZip();
      for (const invoice of invoices) {
        if (!invoice) continue;
        zip.file(`${invoice.invoiceNumber}.pdf`, await renderBrowserPdf(invoice, logo));
      }
      const bytes = await zip.generateAsync({ type: "uint8array" });
      return file(bytes, "application/zip", `WE4U-invoices-${todayInColombo()}.zip`);
    }
    if (path === "/api/invoices/register" && (method === "GET" || method === "POST")) {
      const state = await readState();
      const actor = requireActor(state);
      const ids = method === "POST" ? ((bodySync(init) as { ids?: string[] }).ids ?? []) : [];
      const invoices = ids.length
        ? ids.map((id) => state.invoices.find((invoice) => invoice.id === id)).filter((invoice): invoice is InvoiceRecord => Boolean(invoice))
        : state.invoices;
      const { buildRegisterWorkbook } = await import("@/lib/spreadsheet");
      audit(state, actor, "invoice.register", "invoice", null, `Exported the invoice register with ${invoices.length} rows.`);
      await writeState(state);
      return file(await buildRegisterWorkbook(invoices), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `WE4U-invoice-register-${todayInColombo()}.xlsx`);
    }
    if (path === "/api/reports/hnb" && method === "GET") {
      const state = await readState();
      const actor = requireActor(state);
      const filters = {
        from: parsed.searchParams.get("from") ?? "",
        to: parsed.searchParams.get("to") ?? "",
        currency: parsed.searchParams.get("currency") ?? "",
      };
      const invoices = state.invoices.filter((invoice) => {
        if (invoice.status !== "issued") return false;
        if (filters.from && invoice.paymentDate < filters.from) return false;
        if (filters.to && invoice.paymentDate > filters.to) return false;
        if ((filters.currency === "LKR" || filters.currency === "USD") && invoice.currency !== filters.currency) return false;
        return true;
      });
      const { buildHnbWorkbook } = await import("@/lib/spreadsheet");
      audit(state, actor, "report.hnb", "report", null, `Exported the HNB submission report with ${invoices.length} invoices.`);
      await writeState(state);
      return file(await buildHnbWorkbook(invoices, filters), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `WE4U-HNB-${todayInColombo()}.xlsx`);
    }
    void body;
    return json({ error: "Not found." }, 404);
  } catch (error) {
    return fail(error);
  }
}

function bodySync(init?: RequestInit): unknown {
  if (!init?.body || typeof init.body !== "string") return {};
  try {
    return JSON.parse(init.body) as unknown;
  } catch {
    return {};
  }
}

function assertIds(ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.length === 0) throw new HttpError(400, "Select at least one customer.");
  if (ids.length > MAX_BULK) throw new HttpError(400, `Select at most ${MAX_BULK} records at a time.`);
  const unique = [...new Set(ids.map((id) => String(id)))];
  if (unique.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) throw new HttpError(400, "The selection contains an invalid record.");
  return unique;
}

async function importFile(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > 4 * 1024 * 1024) throw new HttpError(400, "The file is too large to import.");
  const table = await readTable(file.name, bytes);
  if (table.length < 2) throw new HttpError(400, "The file needs a heading row and at least one customer row.");
  return withState(async (state) => {
    const actor = requireActor(state);
    const headerRow = table[0].map((cell) =>
      String(cell ?? "")
        .replace(/^\uFEFF/, "")
        .toLowerCase()
        .replace(/[_./#*]+/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    );
    const aliases: Record<string, string> = {
      "customer id": "customerId",
      customerid: "customerId",
      "customer full name": "fullName",
      "full name": "fullName",
      "customer name": "fullName",
      name: "fullName",
      "mobile number": "mobile",
      mobile: "mobile",
      phone: "mobile",
      telephone: "mobile",
      "email address": "email",
      email: "email",
      "subscription type": "subscription",
      subscription: "subscription",
      package: "subscription",
      "actual payment date": "paymentDate",
      "payment date": "paymentDate",
      "service date": "paymentDate",
      "actual amount paid": "amount",
      "amount paid": "amount",
      "transaction amount": "amount",
      amount: "amount",
      currency: "currency",
      "payment method": "paymentMethod",
      method: "paymentMethod",
      "payment reference": "paymentReference",
      reference: "paymentReference",
      "transaction reference": "paymentReference",
    };
    const columns = new Map<string, number>();
    const warnings: string[] = [];
    headerRow.forEach((header, index) => {
      if (!header) return;
      if (header.includes("verif")) {
        warnings.push("A verification column was ignored. Imported payments stay pending until an administrator verifies them.");
        return;
      }
      if (header.includes("price") || header.includes("list")) {
        warnings.push("A package price column was ignored. Only Actual amount paid is stored.");
        return;
      }
      const field = aliases[header];
      if (field && !columns.has(field)) columns.set(field, index);
    });
    const required = ["customerId", "fullName", "mobile", "email", "subscription", "paymentDate", "amount", "currency", "paymentMethod", "paymentReference"];
    if (required.some((field) => !columns.has(field))) {
      throw new HttpError(400, "The heading row is missing required columns. Download the template and keep its headings.");
    }
    if (table.length - 1 > 2000) throw new HttpError(400, "Import at most 2,000 customer rows at a time.");
    const issues: { row: number; customerId: string; messages: string[]; imported: boolean }[] = [];
    const seen = new Set<string>();
    const fileMobiles = new Set<string>();
    const fileEmails = new Set<string>();
    let imported = 0;
    for (let index = 1; index < table.length; index += 1) {
      const source = table[index];
      if (source.every((cell) => String(cell ?? "").trim() === "")) continue;
      const read = (field: string) => source[columns.get(field) ?? -1] ?? "";
      const customerId = String(read("customerId") ?? "").trim();
      const parsed = validateCustomer(
        {
          customerId,
          fullName: read("fullName"),
          mobile: read("mobile"),
          email: read("email"),
          subscription: read("subscription"),
          paymentDate: read("paymentDate"),
          amount: read("amount"),
          currency: read("currency"),
          paymentMethod: read("paymentMethod"),
          paymentReference: read("paymentReference"),
        },
        state.packages,
      );
      if (!parsed.value) {
        issues.push({ row: index + 1, customerId: customerId || "—", messages: parsed.errors, imported: false });
        continue;
      }
      const key = parsed.value.customerId.toLowerCase();
      if (seen.has(key)) {
        issues.push({ row: index + 1, customerId: parsed.value.customerId, messages: ["This customer ID is repeated in the file. The first row was kept."], imported: false });
        continue;
      }
      const duplicates = duplicateHits(state, parsed.value);
      if (duplicates.some((hit) => hit.reason === "Same customer ID")) {
        issues.push({ row: index + 1, customerId: parsed.value.customerId, messages: ["This customer ID already exists, so the row was not imported."], imported: false });
        continue;
      }
      seen.add(key);
      const messages: string[] = [];
      const mobileKey = digits(parsed.value.mobile);
      const emailKey = parsed.value.email.toLowerCase();
      if (fileMobiles.has(mobileKey) || duplicates.some((hit) => hit.reason === "Same mobile number")) {
        messages.push("Possible duplicate mobile number. The row was imported as pending.");
      }
      if (fileEmails.has(emailKey) || duplicates.some((hit) => hit.reason === "Same email address")) {
        messages.push("Possible duplicate email address. The row was imported as pending.");
      }
      fileMobiles.add(mobileKey);
      fileEmails.add(emailKey);
      if (messages.length) issues.push({ row: index + 1, customerId: parsed.value.customerId, messages, imported: true });
      saveCustomer(state, actor, parsed.value, false);
      imported += 1;
    }
    const hardSkips = issues.filter((issue) => !issue.imported);
    audit(state, actor, "customer.import", "customer", null, `Imported ${imported} customers. ${hardSkips.length} rows were skipped. All imported payments are pending verification.`);
    return { imported, warnings: [...new Set(warnings)], issues };
  });
}

async function readTable(filename: string, bytes: Uint8Array): Promise<unknown[][]> {
  if (filename.toLowerCase().endsWith(".csv")) {
    const text = new TextDecoder().decode(bytes).replace(/^\uFEFF/, "");
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = "";
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (quoted) {
        if (char === '"') {
          if (text[index + 1] === '"') {
            cell += '"';
            index += 1;
          } else quoted = false;
        } else cell += char;
      } else if (char === '"') quoted = true;
      else if (char === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (char === "\n") {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = "";
      } else if (char !== "\r") cell += char;
    }
    if (cell.length || row.length) {
      row.push(cell.trim());
      rows.push(row);
    }
    return rows.filter((entry) => entry.some((value) => value !== ""));
  }
  if (!filename.toLowerCase().endsWith(".xlsx")) throw new HttpError(400, "Upload an Excel .xlsx file or a .csv file.");
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes.buffer as ArrayBuffer);
  const sheet = workbook.getWorksheet("Customers") ?? workbook.worksheets[0];
  if (!sheet) throw new HttpError(400, "The workbook has no worksheet.");
  const rows: unknown[][] = [];
  sheet.eachRow({ includeEmpty: false }, (excelRow) => {
    const values: unknown[] = [];
    excelRow.eachCell({ includeEmpty: true }, (cell, column) => {
      const value = cell.value;
      if (value == null) values[column - 1] = "";
      else if (value instanceof Date) values[column - 1] = value;
      else if (typeof value === "object" && "result" in value) values[column - 1] = value.result ?? "";
      else if (typeof value === "object" && "text" in value) values[column - 1] = String(value.text ?? "");
      else values[column - 1] = typeof value === "string" ? value.trim() : value;
    });
    rows.push(values);
  });
  return rows;
}
