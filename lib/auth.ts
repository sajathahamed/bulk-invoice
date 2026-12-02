import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { asString, dataDir, getDb } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { HttpError } from "@/lib/http";
import type { AuthUser } from "@/lib/types";

const COOKIE = "we4u_session";
const SESSION_HOURS = 12;
const attempts = new Map<string, { count: number; reset: number }>();

function secret(): Buffer {
  const file = path.join(dataDir(), "session.secret");
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, randomBytes(32).toString("hex"));
  }
  return Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex");
}

function sign(sessionId: string, expiresAt: number): string {
  const payload = Buffer.from(JSON.stringify({ sid: sessionId, exp: expiresAt })).toString("base64url");
  const sig = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function readToken(token: string | undefined): { sid: string } | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", secret()).update(payload).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { sid?: string; exp?: number };
    if (!data.sid || !data.exp || data.exp < Date.now()) return null;
    return { sid: data.sid };
  } catch {
    return null;
  }
}

export function hasUsers(): boolean {
  const row = getDb().prepare("SELECT COUNT(*) AS n FROM users").get() as { n?: number | bigint } | undefined;
  return Number(row?.n ?? 0) > 0;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const jar = await cookies();
  const parsed = readToken(jar.get(COOKIE)?.value);
  if (!parsed) return null;
  const row = getDb()
    .prepare(
      `SELECT u.id, u.username, u.display_name, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .get(parsed.sid);
  if (!row) return null;
  if (asString(row, "expires_at") < new Date().toISOString()) {
    getDb().prepare("DELETE FROM sessions WHERE id = ?").run(parsed.sid);
    return null;
  }
  return {
    id: asString(row, "id"),
    username: asString(row, "username"),
    displayName: asString(row, "display_name"),
    sessionId: parsed.sid,
  };
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Sign in required.");
  return user;
}

async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 60 * 60,
  });
}

function createSession(userId: string): string {
  const sessionId = randomUUID();
  const expires = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000).toISOString();
  getDb()
    .prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(sessionId, userId, expires, new Date().toISOString());
  return sign(sessionId, Date.now() + SESSION_HOURS * 60 * 60 * 1000);
}

function assertPassword(password: string) {
  if (typeof password !== "string" || password.length < 10 || password.length > 72) {
    throw new HttpError(400, "Use a password of 10 to 72 characters.");
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new HttpError(400, "Use a password with at least one letter and one number.");
  }
}

function assertUsername(username: string) {
  if (!/^[A-Za-z][A-Za-z0-9._]{2,31}$/.test(username)) {
    throw new HttpError(400, "Username must be 3 to 32 characters and start with a letter.");
  }
}

function rateKey(username: string, request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return `${ip}:${username.toLowerCase()}`;
}

function assertNotLimited(key: string) {
  const entry = attempts.get(key);
  if (entry && entry.reset > Date.now() && entry.count >= 8) {
    throw new HttpError(429, "Too many sign-in attempts. Wait 15 minutes and try again.");
  }
}

function recordFailure(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.reset < now) {
    attempts.set(key, { count: 1, reset: now + 15 * 60 * 1000 });
    return;
  }
  entry.count += 1;
}

export async function setupAdministrator(body: unknown) {
  if (hasUsers()) throw new HttpError(403, "An administrator account already exists.");
  const input = body as { username?: unknown; password?: unknown; displayName?: unknown };
  const username = String(input.username ?? "").trim();
  const displayName = String(input.displayName ?? "").trim().replace(/\s+/g, " ");
  const password = String(input.password ?? "");
  assertUsername(username);
  assertPassword(password);
  if (displayName.length < 2 || displayName.length > 80) {
    throw new HttpError(400, "Enter the administrator's name.");
  }
  const id = randomUUID();
  const passwordHash = await bcrypt.hash(password, 12);
  getDb()
    .prepare("INSERT INTO users (id, username, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, username, passwordHash, displayName, new Date().toISOString());
  const user = { id, username, displayName, sessionId: "" };
  writeAudit(user, "auth.setup", "user", id, `Created the administrator account ${username}.`);
  await setSessionCookie(createSession(id));
}

export async function login(body: unknown, request: Request) {
  const input = body as { username?: unknown; password?: unknown };
  const username = String(input.username ?? "").trim();
  const password = String(input.password ?? "");
  const key = rateKey(username || "blank", request);
  assertNotLimited(key);
  const row = username
    ? getDb().prepare("SELECT id, username, password_hash, display_name FROM users WHERE username = ?").get(username)
    : undefined;
  const hash = row ? asString(row, "password_hash") : "$2a$12$abcdefghijklmnopqrstuuV9o0yq1Qe2e1Qe2e1Qe2e1Qe2e1Qe2e";
  const match = await bcrypt.compare(password, hash).catch(() => false);
  if (!row || !match) {
    recordFailure(key);
    throw new HttpError(401, "The username or password is incorrect.");
  }
  attempts.delete(key);
  const user = {
    id: asString(row, "id"),
    username: asString(row, "username"),
    displayName: asString(row, "display_name"),
  };
  writeAudit(user, "auth.login", "user", user.id, `Signed in as ${user.username}.`);
  await setSessionCookie(createSession(user.id));
}

export async function logout() {
  const user = await getCurrentUser();
  if (user) {
    getDb().prepare("DELETE FROM sessions WHERE id = ?").run(user.sessionId);
    writeAudit(user, "auth.logout", "user", user.id, `Signed out ${user.username}.`);
  }
  const jar = await cookies();
  jar.set(COOKIE, "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
}

export async function changePassword(user: AuthUser, body: unknown) {
  const input = body as { currentPassword?: unknown; newPassword?: unknown };
  const currentPassword = String(input.currentPassword ?? "");
  const newPassword = String(input.newPassword ?? "");
  assertPassword(newPassword);
  const row = getDb().prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id);
  if (!row) throw new HttpError(401, "Sign in required.");
  const match = await bcrypt.compare(currentPassword, asString(row, "password_hash"));
  if (!match) throw new HttpError(400, "The current password is incorrect.");
  const passwordHash = await bcrypt.hash(newPassword, 12);
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, user.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
    writeAudit(user, "auth.password", "user", user.id, "Changed the administrator password.");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  await setSessionCookie(createSession(user.id));
}
