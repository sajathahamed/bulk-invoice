import { logout } from "@/lib/auth";
import { jsonOk, toErrorResponse } from "@/lib/http";

export async function POST() {
  try {
    await logout();
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
