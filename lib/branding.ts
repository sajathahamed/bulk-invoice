import fs from "node:fs";
import path from "node:path";
import { writeAudit } from "@/lib/audit";
import { dataDir } from "@/lib/db";
import { HttpError } from "@/lib/http";
import type { AuthUser } from "@/lib/types";

export function currentLogo(): { bytes: Buffer; type: string } | null {
  const png = path.join(dataDir(), "logo.png");
  const jpg = path.join(dataDir(), "logo.jpg");
  if (fs.existsSync(png)) return { bytes: fs.readFileSync(png), type: "image/png" };
  if (fs.existsSync(jpg)) return { bytes: fs.readFileSync(jpg), type: "image/jpeg" };
  return null;
}

export function hasCustomLogo(): boolean {
  return currentLogo() !== null;
}

export function saveLogo(actor: AuthUser, bytes: Buffer) {
  if (bytes.length === 0 || bytes.length > 1024 * 1024) {
    throw new HttpError(400, "Upload a PNG or JPG logo of 1 MB or less.");
  }
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpg) throw new HttpError(400, "Upload a PNG or JPG logo.");
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.rmSync(path.join(dataDir(), "logo.png"), { force: true });
  fs.rmSync(path.join(dataDir(), "logo.jpg"), { force: true });
  fs.writeFileSync(path.join(dataDir(), png ? "logo.png" : "logo.jpg"), bytes);
  writeAudit(actor, "branding.logo", "company", "logo", "Updated the company logo used on invoices.");
}
