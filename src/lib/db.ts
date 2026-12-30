import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
  dbUrl?: string;
  directPrisma?: PrismaClient;
  directPgPool?: Pool;
  directDbUrl?: string;
};

export function extractSchemaFromUrl(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    return parsed.searchParams.get("schema") || "tws_calendar";
  } catch {
    return "tws_calendar";
  }
}

function isLocalDbHost(connectionString: string): boolean {
  try {
    const host = new URL(connectionString).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0";
  } catch {
    return false;
  }
}

function createPoolAndClient(rawConnectionString: string): {
  pool: Pool;
  client: PrismaClient;
} {
  const schema = extractSchemaFromUrl(rawConnectionString);
  const cleanConnectionString = rawConnectionString.split("?")[0];
  const isLocal = isLocalDbHost(rawConnectionString);

  const pool = new Pool({
    connectionString: cleanConnectionString,
    ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }),
    max: process.env.VERCEL === "1" ? 3 : 6,
    idleTimeoutMillis: 8000,
    connectionTimeoutMillis: 8000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5000,
    allowExitOnIdle: true,
  });

  pool.on("error", (err) => {
    console.error("[TWS Calendar PG Pool] Idle client error:", err.message);
    if (globalForPrisma.pgPool === pool) {
      resetPrismaPool();
    }
  });

  const adapter = new PrismaPg(pool, { schema });
  const client = new PrismaClient({ adapter });
  return { pool, client };
}

export function resetPrismaPool(): void {
  const oldPool = globalForPrisma.pgPool;
  globalForPrisma.prisma = undefined;
  globalForPrisma.pgPool = undefined;
  globalForPrisma.dbUrl = undefined;
  if (oldPool && !oldPool.ended) {
    void oldPool.end().catch(() => {});
  }
}

function getOrCreatePrismaClient(): PrismaClient {
  const rawConnectionString =
    process.env.DATABASE_URL ??
    process.env.DIRECT_URL ??
    "postgresql://postgres:postgres@localhost:5432/tws_calendar?schema=tws_calendar";

  if (
    globalForPrisma.prisma &&
    globalForPrisma.dbUrl === rawConnectionString &&
    globalForPrisma.pgPool &&
    !globalForPrisma.pgPool.ended
  ) {
    return globalForPrisma.prisma;
  }

  if (globalForPrisma.pgPool && !globalForPrisma.pgPool.ended) {
    void globalForPrisma.pgPool.end().catch(() => {});
  }

  const { pool, client } = createPoolAndClient(rawConnectionString);
  globalForPrisma.pgPool = pool;
  globalForPrisma.prisma = client;
  globalForPrisma.dbUrl = rawConnectionString;

  return client;
}

export function getDirectFallbackPrisma(): PrismaClient | null {
  const directUrl = process.env.DIRECT_URL?.trim();
  const primaryUrl = process.env.DATABASE_URL?.trim();
  if (!directUrl || directUrl === primaryUrl) return null;

  if (
    globalForPrisma.directPrisma &&
    globalForPrisma.directDbUrl === directUrl &&
    globalForPrisma.directPgPool &&
    !globalForPrisma.directPgPool.ended
  ) {
    return globalForPrisma.directPrisma;
  }

  if (globalForPrisma.directPgPool && !globalForPrisma.directPgPool.ended) {
    void globalForPrisma.directPgPool.end().catch(() => {});
  }

  const { pool, client } = createPoolAndClient(directUrl);
  globalForPrisma.directPgPool = pool;
  globalForPrisma.directPrisma = client;
  globalForPrisma.directDbUrl = directUrl;
  return client;
}

export function isTransientDbError(err: unknown): boolean {
  const e = err as { code?: string; message?: string; name?: string };
  const msg = String(e?.message || "").toLowerCase();
  return (
    e?.code === "P1001" ||
    e?.code === "P1002" ||
    e?.code === "ECONNRESET" ||
    e?.code === "ETIMEDOUT" ||
    e?.code === "EPIPE" ||
    msg.includes("can't reach database server") ||
    msg.includes("databasenotreachable") ||
    msg.includes("connection terminated") ||
    msg.includes("connection timeout")
  );
}

export async function withDbRetry<T>(
  fn: (client: PrismaClient) => Promise<T>
): Promise<T> {
  try {
    return await fn(prisma);
  } catch (err) {
    if (!isTransientDbError(err)) throw err;
    resetPrismaPool();
    await new Promise((r) => setTimeout(r, 250));
    try {
      return await fn(prisma);
    } catch (retryErr) {
      if (!isTransientDbError(retryErr)) throw retryErr;
      const direct = getDirectFallbackPrisma();
      if (!direct) throw retryErr;
      return await fn(direct);
    }
  }
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getOrCreatePrismaClient();
    const val = Reflect.get(client, prop, client);
    return typeof val === "function" ? val.bind(client) : val;
  },
});
