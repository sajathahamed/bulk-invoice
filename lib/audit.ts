import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import type { AuthUser, AuditEntry } from "@/lib/types";
import { asString, asStringOrNull } from "@/lib/db";

export function writeAudit(
  user: Pick<AuthUser, "id" | "username"> | null,
  action: string,
  entityType: string,
  entityId: string | null,
  summary: string,
) {
  getDb()
    .prepare(
      `INSERT INTO audit_log (id, user_id, username, action, entity_type, entity_id, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(),
      user?.id ?? null,
      user?.username ?? null,
      action,
      entityType,
      entityId,
      summary,
      new Date().toISOString(),
    );
}

export function listAudit(page: number, pageSize: number): { rows: AuditEntry[]; total: number } {
  const db = getDb();
  const total = asNumberRow(db.prepare("SELECT COUNT(*) AS n FROM audit_log").get());
  const offset = (page - 1) * pageSize;
  const rows = db
    .prepare(
      `SELECT id, username, action, entity_type, entity_id, summary, created_at
       FROM audit_log ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    )
    .all(pageSize, offset)
    .map((row) => ({
      id: asString(row, "id"),
      username: asStringOrNull(row, "username"),
      action: asString(row, "action"),
      entityType: asString(row, "entity_type"),
      entityId: asStringOrNull(row, "entity_id"),
      summary: asString(row, "summary"),
      createdAt: asString(row, "created_at"),
    }));
  return { rows, total };
}

function asNumberRow(row: Record<string, import("node:sqlite").SqlValue> | undefined): number {
  const value = row?.n;
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  return 0;
}
