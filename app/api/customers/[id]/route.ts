import { requireUser } from "@/lib/auth";
import { deleteCustomer, updateCustomer } from "@/lib/customers";
import { assertSameOrigin, jsonOk, readBody, toErrorResponse } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    await updateCustomer(user, id, await readBody(request));
    return jsonOk({ id });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    await deleteCustomer(user, id, await readBody(request));
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
