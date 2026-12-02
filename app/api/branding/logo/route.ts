import { requireUser } from "@/lib/auth";
import { currentLogo, saveLogo } from "@/lib/branding";
import { assertSameOrigin, HttpError, jsonOk, toErrorResponse } from "@/lib/http";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    await requireUser();
    const logo = await currentLogo();
    if (!logo) throw new HttpError(404, "No logo has been uploaded.");
    return new NextResponse(new Uint8Array(logo.bytes) as unknown as BodyInit, {
      headers: {
        "Content-Type": logo.type,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const form = await request.formData();
    const file = form.get("logo");
    if (!(file instanceof File)) throw new HttpError(400, "Choose a PNG or JPG logo.");
    await saveLogo(user, Buffer.from(await file.arrayBuffer()));
    return jsonOk({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
