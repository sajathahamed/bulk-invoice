import type { NextConfig } from "next";

const hasDatabase = Boolean(
  process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_PRISMA_URL,
);

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BROWSER_MODE: process.env.VERCEL === "1" && !hasDatabase ? "1" : "",
  },
  poweredByHeader: false,
  serverExternalPackages: ["exceljs", "bcryptjs", "pdf-lib", "@pdf-lib/fontkit", "postgres"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
        ],
      },
    ];
  },
};

export default nextConfig;
