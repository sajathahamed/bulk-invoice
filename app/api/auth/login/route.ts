import { login } from "@/lib/auth";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await login(await readBody(request), request);
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
