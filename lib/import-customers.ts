import ExcelJS from "exceljs";
import { writeAudit } from "@/lib/audit";
import {
  findDuplicateHits,
  insertImportedCustomers,
  listPackages,
  parseCustomerFields,
} from "@/lib/customers";
import { HttpError } from "@/lib/http";
import type { AuthUser, CustomerInput } from "@/lib/types";

const HEADER_ALIASES: Record<string, string> = {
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

const REQUIRED = [
  "customerId",
  "fullName",
  "mobile",
  "email",
  "subscription",
  "paymentDate",
  "amount",
  "currency",
  "paymentMethod",
  "paymentReference",
];

export type ImportIssue = { row: number; customerId: string; messages: string[]; imported: boolean };

function normaliseHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[_./#*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cellRaw(cell: ExcelJS.Cell): unknown {
  const value = cell.value;
  if (value == null) return "";
  if (value instanceof Date) return value;
  if (typeof value === "object" && value && "result" in value) return value.result ?? "";
  if (typeof value === "object" && value && "text" in value) return String(value.text ?? "");
  if (typeof value === "object" && value && "richText" in value) return cell.text ?? "";
  return typeof value === "string" ? value.trim() : value;
}

function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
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

async function readRows(filename: string, bytes: Buffer): Promise<unknown[][]> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv")) {
    return parseCsv(bytes.toString("utf8"));
  }
  if (!lower.endsWith(".xlsx")) {
    throw new HttpError(400, "Upload an Excel .xlsx file or a .csv file.");
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  const sheet = workbook.getWorksheet("Customers") ?? workbook.worksheets[0];
  if (!sheet) throw new HttpError(400, "The workbook has no worksheet.");
  const rows: unknown[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: unknown[] = [];
    row.eachCell({ includeEmpty: true }, (cell, column) => {
      values[column - 1] = cellRaw(cell);
    });
    rows.push(values);
  });
  return rows;
}

export async function importCustomers(actor: AuthUser, filename: string, bytes: Buffer) {
  const limit = process.env.VERCEL === "1" ? 4 * 1024 * 1024 : 5 * 1024 * 1024;
  if (bytes.length > limit) throw new HttpError(400, "The file is too large to import.");
  const table = await readRows(filename, bytes);
  if (table.length < 2) throw new HttpError(400, "The file needs a heading row and at least one customer row.");
  const headerRow = table[0].map((cell) => normaliseHeader(String(cell ?? "")));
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
    const field = HEADER_ALIASES[header];
    if (field && !columns.has(field)) columns.set(field, index);
  });
  const missing = REQUIRED.filter((field) => !columns.has(field));
  if (missing.length) {
    throw new HttpError(400, "The heading row is missing required columns. Download the template and keep its headings.");
  }
  if (table.length - 1 > 2000) {
    throw new HttpError(400, "Import at most 2,000 customer rows at a time.");
  }
  const packages = await listPackages();
  const accepted: CustomerInput[] = [];
  const issues: ImportIssue[] = [];
  const seenIds = new Set<string>();
  const fileMobiles = new Map<string, number>();
  const fileEmails = new Map<string, number>();

  for (let index = 1; index < table.length; index += 1) {
    const source = table[index];
    const read = (field: string) => source[columns.get(field) ?? -1] ?? "";
    const customerId = String(read("customerId") ?? "").trim();
    if (source.every((cell) => String(cell ?? "").trim() === "")) continue;
    const parsed = await parseCustomerFields(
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
      packages,
    );
    if (!parsed.value) {
      issues.push({ row: index + 1, customerId: customerId || "—", messages: parsed.errors, imported: false });
      continue;
    }
    const key = parsed.value.customerId.toLowerCase();
    if (seenIds.has(key)) {
      issues.push({
        row: index + 1,
        customerId: parsed.value.customerId,
        messages: ["This customer ID is repeated in the file. The first row was kept."],
        imported: false,
      });
      continue;
    }
    const duplicates = await findDuplicateHits(parsed.value);
    if (duplicates.some((hit) => hit.reason === "Same customer ID")) {
      issues.push({
        row: index + 1,
        customerId: parsed.value.customerId,
        messages: ["This customer ID already exists, so the row was not imported."],
        imported: false,
      });
      continue;
    }
    seenIds.add(key);
    const mobileKey = parsed.value.mobile.replace(/\D/g, "");
    const emailKey = parsed.value.email.toLowerCase();
    const messages: string[] = [];
    if (fileMobiles.has(mobileKey) || duplicates.some((hit) => hit.reason === "Same mobile number")) {
      messages.push("Possible duplicate mobile number. The row was imported as pending.");
    }
    if (fileEmails.has(emailKey) || duplicates.some((hit) => hit.reason === "Same email address")) {
      messages.push("Possible duplicate email address. The row was imported as pending.");
    }
    fileMobiles.set(mobileKey, index + 1);
    fileEmails.set(emailKey, index + 1);
    if (messages.length) {
      issues.push({ row: index + 1, customerId: parsed.value.customerId, messages, imported: true });
    }
    accepted.push(parsed.value);
  }

  const imported = await insertImportedCustomers(actor, accepted);
  const hardSkips = issues.filter((issue) => !issue.imported);
  await writeAudit(
    actor,
    "customer.import",
    "customer",
    null,
    `Imported ${imported} customers. ${hardSkips.length} rows were skipped. All imported payments are pending verification.`,
  );
  return {
    imported,
    warnings: [...new Set(warnings)],
    issues,
  };
}
