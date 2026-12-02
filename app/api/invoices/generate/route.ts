import { requireUser } from "@/lib/auth";

export const maxDuration = 60;
import { generateInvoices } from "@/lib/invoices";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const body = (await readBody(request)) as { ids?: unknown };
    return jsonOk(await generateInvoices(user, body.ids));
  } catch (error) {
    return toErrorResponse(error);
  }
}
