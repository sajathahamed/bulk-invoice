import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SETUP_PATH = "/setup-database";

function productionReady(): boolean {
  if (process.env.VERCEL !== "1") return true;
  const url = process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL_NON_POOLING;
  return Boolean(url) && (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32;
}

export function middleware(request: NextRequest) {
  if (productionReady()) return NextResponse.next();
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
