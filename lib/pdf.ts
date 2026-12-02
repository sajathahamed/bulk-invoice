import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { COMPANY, RECONSTRUCTED_LABEL, RECONSTRUCTION_NOTE } from "@/lib/company";
import { dataDir } from "@/lib/db";
import { formatDisplayDate, formatMoney } from "@/lib/format";
import type { InvoiceRecord } from "@/lib/types";

const pine = rgb(20 / 255, 61 / 255, 44 / 255);
const ink = rgb(20 / 255, 34 / 255, 28 / 255);
const muted = rgb(80 / 255, 99 / 255, 90 / 255);
const line = rgb(214 / 255, 226 / 255, 218 / 255);
const paper = rgb(1, 1, 1);
const bannerBg = rgb(252 / 255, 242 / 255, 240 / 255);
const bannerInk = rgb(140 / 255, 42 / 255, 36 / 255);
const soft = rgb(232 / 255, 244 / 255, 237 / 255);

function winAnsiSafe(value: string): string {
  return value.replaceAll("–", "-").replaceAll("—", "-").replaceAll("’", "'");
}

function isWinAnsi(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 32 && code <= 126) continue;
    if (code >= 160 && code <= 255) continue;
    return false;
  }
  return true;
}

function readLogo(): { bytes: Uint8Array; kind: "png" | "jpg" } | null {
  const png = path.join(dataDir(), "logo.png");
  const jpg = path.join(dataDir(), "logo.jpg");
  if (fs.existsSync(png)) return { bytes: fs.readFileSync(png), kind: "png" };
  if (fs.existsSync(jpg)) return { bytes: fs.readFileSync(jpg), kind: "jpg" };
  return null;
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function drawPair(page: PDFPage, font: PDFFont, bold: PDFFont, label: string, value: string, x: number, y: number) {
  page.drawText(label, { x, y, size: 8, font, color: muted });
  page.drawText(value, { x, y: y - 14, size: 11, font: bold, color: ink });
}

export async function renderInvoicePdf(invoice: InvoiceRecord): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${invoice.invoiceNumber} reconstructed invoice copy`);
  pdf.setAuthor(COMPANY.legalName);
  pdf.setSubject("Reconstructed invoice copy");
  pdf.setCreator("WE 4 U Invoice Management System");
  const page = pdf.addPage([595.28, 841.89]);
  let regular: PDFFont;
  let bold: PDFFont;
  let embedded = false;
  const fontPairs = [
    [path.join(process.cwd(), "assets", "fonts", "NotoSans-Regular.ttf"), path.join(process.cwd(), "assets", "fonts", "NotoSans-Bold.ttf")],
    ["C:\\Windows\\Fonts\\segoeui.ttf", "C:\\Windows\\Fonts\\segoeuib.ttf"],
  ];
  const pair = fontPairs.find(([regularPath, boldPath]) => fs.existsSync(regularPath) && fs.existsSync(boldPath));
  if (pair) {
    pdf.registerFontkit(fontkit);
    regular = await pdf.embedFont(fs.readFileSync(pair[0]), { subset: true });
    bold = await pdf.embedFont(fs.readFileSync(pair[1]), { subset: true });
    embedded = true;
  } else {
    regular = await pdf.embedFont(StandardFonts.Helvetica);
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  }

  const text = (value: string) => (embedded ? value : winAnsiSafe(value));
  const fields = [
    invoice.customerName,
    invoice.customerId,
    invoice.mobile,
    invoice.email,
    invoice.description,
    invoice.paymentMethod,
    invoice.paymentReference,
    invoice.subscriptionName,
  ];
  if (!embedded && fields.some((field) => !isWinAnsi(winAnsiSafe(field)))) {
    throw new Error("This invoice contains characters the built-in font cannot print.");
  }

  page.drawRectangle({ x: 0, y: 760, width: 595.28, height: 82, color: pine });
  const logo = readLogo();
  let textX = 48;
  if (logo) {
    const image = logo.kind === "png" ? await pdf.embedPng(logo.bytes) : await pdf.embedJpg(logo.bytes);
    const scale = Math.min(46 / image.width, 46 / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    page.drawImage(image, { x: 36, y: 778, width, height });
    textX = 36 + width + 14;
  } else {
    page.drawRectangle({ x: 36, y: 778, width: 42, height: 42, color: paper });
    page.drawText("W4", { x: 46, y: 793, size: 14, font: bold, color: pine });
    textX = 90;
  }
  page.drawText(text(COMPANY.legalName), { x: textX, y: 808, size: 16, font: bold, color: paper });
  page.drawText(text(COMPANY.business), { x: textX, y: 790, size: 8.5, font: regular, color: rgb(0.86, 0.93, 0.89) });
  page.drawText(`${COMPANY.websiteLabel}  ·  ${COMPANY.country}`, {
    x: textX,
    y: 776,
    size: 8.5,
    font: regular,
    color: rgb(0.86, 0.93, 0.89),
  });

  page.drawRectangle({ x: 36, y: 704, width: 523, height: 40, color: bannerBg, borderColor: bannerInk, borderWidth: 1 });
  page.drawText(text(RECONSTRUCTED_LABEL), { x: 48, y: 719, size: 13, font: bold, color: bannerInk });

  drawPair(page, regular, bold, "Invoice number", invoice.invoiceNumber, 40, 678);
  drawPair(page, regular, bold, "Document preparation date", formatDisplayDate(invoice.documentDate), 230, 678);
  drawPair(page, regular, bold, "Original payment date", formatDisplayDate(invoice.paymentDate), 420, 678);

  page.drawRectangle({ x: 36, y: 520, width: 523, height: 108, color: soft });
  page.drawText("CUSTOMER", { x: 48, y: 606, size: 8, font: bold, color: pine });
  page.drawText(text(invoice.customerName), { x: 48, y: 586, size: 13, font: bold, color: ink });
  page.drawText(`Customer ID  ${text(invoice.customerId)}`, { x: 48, y: 566, size: 10, font: regular, color: ink });
  page.drawText(`Mobile  ${text(invoice.mobile)}`, { x: 48, y: 548, size: 10, font: regular, color: ink });
  page.drawText(`Email  ${text(invoice.email)}`, { x: 300, y: 548, size: 10, font: regular, color: ink });

  page.drawText("SERVICE", { x: 40, y: 496, size: 8, font: bold, color: pine });
  page.drawRectangle({ x: 36, y: 474, width: 523, height: 18, color: pine });
  page.drawText("Description", { x: 48, y: 479, size: 8, font: bold, color: paper });
  page.drawText("Duration", { x: 330, y: 479, size: 8, font: bold, color: paper });
  page.drawText("Amount", { x: 460, y: 479, size: 8, font: bold, color: paper });

  const description = `${text(invoice.description)} (${text(invoice.subscriptionName)})`;
  const descriptionLines = wrap(description, regular, 10, 270).slice(0, 3);
  descriptionLines.forEach((descriptionLine, index) => {
    page.drawText(descriptionLine, { x: 48, y: 452 - index * 14, size: 10, font: regular, color: ink });
  });
  page.drawText(text(invoice.durationLabel), { x: 330, y: 452, size: 10, font: regular, color: ink });
  page.drawText(formatMoney(invoice.amountCents, invoice.currency), {
    x: 450,
    y: 452,
    size: 11,
    font: bold,
    color: ink,
  });
  page.drawLine({ start: { x: 36, y: 400 }, end: { x: 559, y: 400 }, thickness: 0.6, color: line });

  page.drawText("PAYMENT RECORD", { x: 40, y: 376, size: 8, font: bold, color: pine });
  page.drawRectangle({ x: 36, y: 258, width: 523, height: 104, borderColor: line, borderWidth: 1 });
  const paymentLines: Array<[string, string]> = [
    ["Actual amount received", formatMoney(invoice.amountCents, invoice.currency)],
    ["Currency", invoice.currency],
    ["Payment method", text(invoice.paymentMethod)],
    ["Payment reference", text(invoice.paymentReference)],
    ["Payment verification", invoice.verificationStatus],
  ];
  paymentLines.forEach(([label, value], index) => {
    const y = 342 - index * 16;
    page.drawText(label, { x: 48, y, size: 9, font: regular, color: muted });
    page.drawText(value, { x: 220, y, size: 10, font: bold, color: ink });
  });

  if (invoice.status === "void") {
    page.drawText("VOID", { x: 180, y: 360, size: 64, font: bold, color: rgb(0.7, 0.2, 0.16), opacity: 0.18 });
  }

  const noteLines = wrap(text(RECONSTRUCTION_NOTE), regular, 9, 500);
  const noteY = 150;
  page.drawRectangle({ x: 36, y: noteY - noteLines.length * 12 - 16, width: 523, height: noteLines.length * 12 + 28, color: rgb(0.98, 0.98, 0.97) });
  noteLines.forEach((noteLine, index) => {
    page.drawText(noteLine, { x: 48, y: noteY - index * 12, size: 9, font: regular, color: ink });
  });

  page.drawText(`${COMPANY.legalName}  ·  ${COMPANY.country}  ·  Reconstructed copy prepared from existing records`, {
    x: 36,
    y: 36,
    size: 8,
    font: regular,
    color: muted,
  });
  page.drawText("List prices are not printed. The amount is the actual recorded payment.", {
    x: 36,
    y: 24,
    size: 8,
    font: regular,
    color: muted,
  });

  return pdf.save();
}
