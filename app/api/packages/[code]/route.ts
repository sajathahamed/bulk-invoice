import { requireUser } from "@/lib/auth";
import { updatePackage } from "@/lib/customers";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function PATCH(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { code } = await context.params;
    await updatePackage(user, code, await readBody(request));
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
