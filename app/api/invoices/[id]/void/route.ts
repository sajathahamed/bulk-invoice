import { requireUser } from "@/lib/auth";
import { voidInvoice } from "@/lib/invoices";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    await voidInvoice(user, id, await readBody(request));
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
