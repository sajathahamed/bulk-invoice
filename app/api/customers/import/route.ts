import { requireUser } from "@/lib/auth";

export const maxDuration = 60;
import { importCustomers } from "@/lib/import-customers";
import { assertSameOrigin, jsonOk, toErrorResponse } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return jsonOk({ error: "Choose an Excel or CSV file." }, 400);
    }
    const result = await importCustomers(user, file.name, Buffer.from(await file.arrayBuffer()));
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
