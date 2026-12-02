import JSZip from "jszip";

export const maxDuration = 60;
import { requireUser } from "@/lib/auth";
import { todayInColombo } from "@/lib/format";
import { assertSameOrigin, fileResponse, readBody, toErrorResponse } from "@/lib/http";
import { invoicesByIds } from "@/lib/invoices";
import { renderInvoicePdf } from "@/lib/pdf";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireUser();
    const body = (await readBody(request)) as { ids?: string[] };
    const invoices = await invoicesByIds(body.ids ?? []);
    const zip = new JSZip();
    for (const invoice of invoices) {
      const pdf = await renderInvoicePdf(invoice);
      zip.file(`${invoice.invoiceNumber}.pdf`, pdf);
    }
    const bytes = await zip.generateAsync({ type: "uint8array" });
    return fileResponse(bytes, "application/zip", `WE4U-invoices-${todayInColombo()}.zip`);
  } catch (error) {
    return toErrorResponse(error);
  }
}
