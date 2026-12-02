import { requireUser } from "@/lib/auth";
import { setVerification } from "@/lib/customers";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    await setVerification(user, id, await readBody(request));
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
