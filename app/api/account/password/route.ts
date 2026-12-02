import { changePassword, requireUser } from "@/lib/auth";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    await changePassword(user, await readBody(request));
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
