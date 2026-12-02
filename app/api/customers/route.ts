import { requireUser } from "@/lib/auth";
import { createCustomer } from "@/lib/customers";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const id = await createCustomer(user, await readBody(request));
    return jsonOk({ id }, 201);
  } catch (error) {
    return toErrorResponse(error);
  }
}
