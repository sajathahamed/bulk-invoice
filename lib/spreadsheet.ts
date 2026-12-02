import ExcelJS from "exceljs";
import { COMPANY, RECONSTRUCTION_NOTE } from "@/lib/company";
import { centsToAmount, formatDisplayDate, todayInColombo } from "@/lib/format";
import type { InvoiceRecord } from "@/lib/types";

const headerFill: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF143D2C" },
};

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Calibri", size: 11 };
  row.fill = headerFill;
  row.alignment = { vertical: "middle" };
  row.height = 22;
}

function moneyColumns(sheet: ExcelJS.Worksheet, indexes: number[]) {
  for (const index of indexes) {
    sheet.getColumn(index).numFmt = "#,##0.00";
  }
}

export async function buildRegisterWorkbook(invoices: InvoiceRecord[]): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = COMPANY.legalName;
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Invoice register");
  sheet.addRow([`${COMPANY.legalName} — Master invoice register`]);
  sheet.mergeCells("A1:Q1");
  sheet.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF143D2C" } };
  sheet.addRow([RECONSTRUCTION_NOTE]);
  sheet.mergeCells("A2:Q2");
  sheet.getCell("A2").alignment = { wrapText: true };
  sheet.getRow(2).height = 32;
  sheet.addRow([`Prepared ${formatDisplayDate(todayInColombo())}`]);
  const headers = [
    "Invoice number",
    "Document preparation date",
    "Original payment date",
    "Customer ID",
    "Customer name",
    "Mobile",
    "Email",
    "Subscription package",
    "Duration",
    "Description",
    "Amount",
    "Currency",
    "Payment method",
    "Payment reference",
    "Verification status",
    "Invoice status",
    "Reconstructed copy",
  ];
  const header = sheet.addRow(headers);
  styleHeader(header);
  for (const invoice of invoices) {
    const row = sheet.addRow([
      invoice.invoiceNumber,
      invoice.documentDate,
      invoice.paymentDate,
      invoice.customerId,
      invoice.customerName,
      invoice.mobile,
      invoice.email,
      invoice.subscriptionName,
      invoice.durationLabel,
      invoice.description,
      centsToAmount(invoice.amountCents),
      invoice.currency,
      invoice.paymentMethod,
      invoice.paymentReference,
      invoice.verificationStatus,
      invoice.status,
      "Yes",
    ]);
    row.getCell(11).numFmt = "#,##0.00";
  }
  sheet.views = [{ state: "frozen", ySplit: 4 }];
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: headers.length } };
  sheet.columns.forEach((column) => {
    column.width = Math.min(42, Math.max(16, (column.header?.toString().length ?? 12) + 4));
  });
  sheet.getColumn(1).width = 18;
  sheet.getColumn(5).width = 28;
  sheet.getColumn(10).width = 46;
  const bytes = await workbook.xlsx.writeBuffer();
  return new Uint8Array(bytes);
}

export async function buildHnbWorkbook(invoices: InvoiceRecord[], filters: { from?: string; to?: string }): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = COMPANY.legalName;
  const sheet = workbook.addWorksheet("HNB submission");
  sheet.addRow([`${COMPANY.legalName} — HNB submission report`]);
  sheet.mergeCells("A1:J1");
  sheet.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF143D2C" } };
  const range =
    filters.from || filters.to
      ? `Payment dates ${filters.from || "beginning"} to ${filters.to || "latest"}`
      : "All payment dates";
  sheet.addRow([`${range}. Amounts are the actual recorded transactions and are totalled separately by currency.`]);
  sheet.mergeCells("A2:J2");
  const headers = [
    "Invoice number",
    "Customer ID",
    "Customer name",
    "Payment date",
    "Subscription package",
    "Amount",
    "Currency",
    "Payment method",
    "Payment reference",
    "Verification status",
  ];
  const header = sheet.addRow(headers);
  styleHeader(header);
  for (const invoice of invoices) {
    const row = sheet.addRow([
      invoice.invoiceNumber,
      invoice.customerId,
      invoice.customerName,
      invoice.paymentDate,
      invoice.subscriptionName,
      centsToAmount(invoice.amountCents),
      invoice.currency,
      invoice.paymentMethod,
      invoice.paymentReference,
      invoice.verificationStatus,
    ]);
    row.getCell(6).numFmt = "#,##0.00";
  }
  const totals = new Map<string, { count: number; cents: number }>();
  for (const invoice of invoices) {
    const current = totals.get(invoice.currency) ?? { count: 0, cents: 0 };
    current.count += 1;
    current.cents += invoice.amountCents;
    totals.set(invoice.currency, current);
  }
  sheet.addRow([]);
  const countRow = sheet.addRow(["Total invoice count", invoices.length]);
  countRow.font = { bold: true };
  for (const currency of ["LKR", "USD"]) {
    const total = totals.get(currency) ?? { count: 0, cents: 0 };
    const row = sheet.addRow([
      `Total transaction value (${currency})`,
      centsToAmount(total.cents),
      `${total.count} invoice${total.count === 1 ? "" : "s"}`,
    ]);
    row.font = { bold: true };
    row.getCell(2).numFmt = "#,##0.00";
  }
  sheet.addRow([]);
  sheet.addRow(["Currencies are not added together."]);
  sheet.views = [{ state: "frozen", ySplit: 3 }];
  sheet.columns.forEach((column) => {
    column.width = 24;
  });
  sheet.getColumn(3).width = 32;
  sheet.getColumn(5).width = 28;
  moneyColumns(sheet, [6]);
  const bytes = await workbook.xlsx.writeBuffer();
  return new Uint8Array(bytes);
}

export async function buildTemplateWorkbook(): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = COMPANY.legalName;
  const instructions = workbook.addWorksheet("Instructions");
  const lines = [
    `${COMPANY.legalName} customer import`,
    "",
    "Enter one customer per row on the Customers sheet. Do not add sample people.",
    "Required columns are already named. Do not rename them.",
    "Subscription type: Monthly, Yearly, 2 Years or 3 Years.",
    "Actual payment date: YYYY-MM-DD or DD/MM/YYYY. This is the date the payment happened, not today.",
    "Actual amount paid: the amount that was received. Do not type the package list price unless that was the amount received.",
    "Currency: LKR or USD. This is required even when it matches the package.",
    "Payment reference: the receipt or transaction reference from the payment record.",
    "Imported rows stay Pending. Nothing in this file can mark a payment as verified.",
    "A repeated customer ID is skipped. The same mobile number or email is imported and reported as a possible duplicate.",
  ];
  lines.forEach((line) => instructions.addRow([line]));
  instructions.getColumn(1).width = 120;
  instructions.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF143D2C" } };

  const sheet = workbook.addWorksheet("Customers");
  const headers = [
    "Customer ID",
    "Customer full name",
    "Mobile number",
    "Email address",
    "Subscription type",
    "Actual payment date",
    "Actual amount paid",
    "Currency",
    "Payment method",
    "Payment reference",
  ];
  const header = sheet.addRow(headers);
  styleHeader(header);
  for (let rowNumber = 2; rowNumber <= 101; rowNumber += 1) {
    sheet.getCell(`E${rowNumber}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"Monthly,Yearly,2 Years,3 Years"'],
    };
    sheet.getCell(`H${rowNumber}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"LKR,USD"'],
    };
    sheet.getCell(`F${rowNumber}`).numFmt = "yyyy-mm-dd";
  }
  sheet.columns.forEach((column, index) => {
    column.width = Math.max(20, headers[index].length + 4);
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const bytes = await workbook.xlsx.writeBuffer();
  return new Uint8Array(bytes);
}

export function csvTemplate(): string {
  return "\uFEFFCustomer ID,Customer full name,Mobile number,Email address,Subscription type,Actual payment date,Actual amount paid,Currency,Payment method,Payment reference\r\n";
}
