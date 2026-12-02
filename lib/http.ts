import { NextResponse } from "next/server";

export class HttpError extends Error {
  status: number;
  details: Record<string, unknown> | undefined;

  constructor(status: number, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

export function jsonOk(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function toErrorResponse(error: unknown) {
  if (error instanceof HttpError) {
    return NextResponse.json(
      { error: error.message, ...(error.details ?? {}) },
      { status: error.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  console.error(error instanceof Error ? error.message : "Unexpected error");
  return NextResponse.json(
    { error: "Something went wrong while processing the request." },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}

export async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "The request could not be read.");
  }
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("host");
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "The request was rejected.");
  }
  if (!host || originHost !== host) {
    throw new HttpError(403, "The request was rejected.");
  }
}

export function fileResponse(bytes: Uint8Array, contentType: string, filename: string) {
  return new NextResponse(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, "")}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
