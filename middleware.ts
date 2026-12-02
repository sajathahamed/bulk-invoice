import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { browserMode } from "@/lib/browser-mode";
import { databaseConfigured, isVercel } from "@/lib/runtime-env";

const SETUP_PATH = "/setup-database";

export function middleware(request: NextRequest) {
  if (browserMode() || !isVercel() || databaseConfigured()) return NextResponse.next();
  const { pathname } = request.nextUrl;
  if (pathname === SETUP_PATH || pathname.startsWith("/_next") || pathname === "/icon.svg" || pathname === "/favicon.ico") {
    return NextResponse.next();
  }
  const url = request.nextUrl.clone();
  url.pathname = SETUP_PATH;
  url.search = "";
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
