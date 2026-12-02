import { requireUser } from "@/lib/auth";
import { previewInvoices } from "@/lib/invoices";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireUser();
    const body = (await readBody(request)) as { ids?: unknown };
    return jsonOk(await previewInvoices(body.ids));
  } catch (error) {
    return toErrorResponse(error);
  }
}
