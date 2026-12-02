export function databaseUrl(): string | undefined {
  return (
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_PRISMA_URL
  );
}

export function hasSessionSecret(): boolean {
  return (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32;
}

export function isVercel(): boolean {
  return process.env.VERCEL === "1";
}

export function databaseConfigured(): boolean {
  return Boolean(databaseUrl()) && hasSessionSecret();
}
