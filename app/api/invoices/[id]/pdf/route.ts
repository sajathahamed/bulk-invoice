import { requireUser } from "@/lib/auth";

export const maxDuration = 60;
import { fileResponse, HttpError, toErrorResponse } from "@/lib/http";
import { getInvoice } from "@/lib/invoices";
import { renderInvoicePdf } from "@/lib/pdf";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const { id } = await context.params;
    const invoice = await getInvoice(id);
    if (!invoice) throw new HttpError(404, "Invoice not found.");
    const pdf = await renderInvoicePdf(invoice);
    return fileResponse(pdf, "application/pdf", `${invoice.invoiceNumber}.pdf`);
  } catch (error) {
    return toErrorResponse(error);
  }
}
