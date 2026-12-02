import { writeAudit } from "@/lib/audit";

export const maxDuration = 60;
import { requireUser } from "@/lib/auth";
import { todayInColombo } from "@/lib/format";
import { assertSameOrigin, fileResponse, readBody, toErrorResponse } from "@/lib/http";
import { invoicesByIds, listInvoices } from "@/lib/invoices";
import { buildRegisterWorkbook } from "@/lib/spreadsheet";

async function send(ids?: string[]) {
  const user = await requireUser();
  const invoices = ids && ids.length ? await invoicesByIds(ids) : await listInvoices();
  const bytes = await buildRegisterWorkbook(invoices);
  await writeAudit(user, "invoice.register", "invoice", null, `Exported the invoice register with ${invoices.length} rows.`);
  return fileResponse(
    bytes,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    `WE4U-invoice-register-${todayInColombo()}.xlsx`,
  );
}

export async function GET() {
  try {
    return await send();
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await readBody(request)) as { ids?: string[] };
    return await send(body.ids);
  } catch (error) {
    return toErrorResponse(error);
  }
}
