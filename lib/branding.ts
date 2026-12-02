import { writeAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { HttpError } from "@/lib/http";
import type { AuthUser } from "@/lib/types";

export async function currentLogo(): Promise<{ bytes: Buffer; type: string } | null> {
  const db = await getDb();
  const row = await db.prepare("SELECT mime, content FROM company_assets WHERE name = 'logo'").get();
  if (!row || typeof row.content !== "string" || typeof row.mime !== "string") return null;
  return { bytes: Buffer.from(row.content, "base64"), type: row.mime };
}

export async function hasCustomLogo(): Promise<boolean> {
  return (await currentLogo()) !== null;
}

export async function saveLogo(actor: AuthUser, bytes: Buffer) {
  if (bytes.length === 0 || bytes.length > 1024 * 1024) {
    throw new HttpError(400, "Upload a PNG or JPG logo of 1 MB or less.");
  }
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpg) throw new HttpError(400, "Upload a PNG or JPG logo.");
  const db = await getDb();
  await db.prepare("DELETE FROM company_assets WHERE name = 'logo'").run();
  await db
    .prepare("INSERT INTO company_assets (name, mime, content) VALUES ('logo', ?, ?)")
    .run(png ? "image/png" : "image/jpeg", bytes.toString("base64"));
  await writeAudit(actor, "branding.logo", "company", "logo", "Updated the company logo used on invoices.");
}
