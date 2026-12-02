import { randomUUID } from "node:crypto";
import { asNumber, asString, asStringOrNull, getDb } from "@/lib/db";
import type { AuthUser, AuditEntry } from "@/lib/types";

export async function writeAudit(
  user: Pick<AuthUser, "id" | "username"> | null,
  action: string,
  entityType: string,
  entityId: string | null,
  summary: string,
) {
  const db = await getDb();
  await db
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

export async function listAudit(page: number, pageSize: number): Promise<{ rows: AuditEntry[]; total: number }> {
  const db = await getDb();
  const total = asNumber((await db.prepare("SELECT COUNT(*) AS n FROM audit_log").get()) ?? { n: 0 }, "n");
  const offset = (page - 1) * pageSize;
  const rows = (
    await db
      .prepare(
        `SELECT id, username, action, entity_type, entity_id, summary, created_at
         FROM audit_log ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      )
      .all(pageSize, offset)
  ).map((row) => ({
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
