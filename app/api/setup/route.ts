import { setupAdministrator } from "@/lib/auth";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await setupAdministrator(await readBody(request));
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
