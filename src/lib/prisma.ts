import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "@/generated/prisma/client";

const require = createRequire(import.meta.url);

type GlobalPrismaStore = typeof globalThis & {
  __funwindoPrisma?: PrismaClient;
  __funwindoPglite?: PGlite;
  __funwindoPgPool?: pg.Pool;
  __funwindoDatabaseUrl?: string;
};

const globalForPrisma = globalThis as GlobalPrismaStore;

function resolveDatabaseUrl(explicitUrl?: string): string {
  if (explicitUrl) {
    return explicitUrl;
  }

  if (!process.env.DATABASE_URL && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile();
    } catch {
      // .env is optional in container/CI runtimes
    }
  }

  return process.env.DATABASE_URL ?? "pglite://./prisma/pglite-data";
}

function isPgliteUrl(url: string): boolean {
  return url.startsWith("pglite://") || url === "memory://";
}

function createPgliteDriver(databaseUrl: string): PGlite {
  const { PGlite: PGliteCtor } = require("@electric-sql/pglite") as {
    PGlite: new (dataDir?: string) => PGlite;
  };

  const target =
    databaseUrl === "memory://"
      ? "memory://"
      : databaseUrl.slice("pglite://".length);

  if (
    !target ||
    target === "memory" ||
    target === "memory://" ||
    target === ":memory:"
  ) {
    return new PGliteCtor();
  }

  const resolvedDir = path.isAbsolute(target)
    ? target
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), target);

  fs.mkdirSync(resolvedDir, { recursive: true });
  return new PGliteCtor(resolvedDir);
}

export function createPrismaInstance(explicitUrl?: string): {
  client: PrismaClient;
  pglite?: PGlite;
  pool?: pg.Pool;
} {
  const databaseUrl = resolveDatabaseUrl(explicitUrl);

  if (isPgliteUrl(databaseUrl)) {
    const pglite = createPgliteDriver(databaseUrl);
    const { PrismaPGlite } = require("pglite-prisma-adapter") as {
      PrismaPGlite: new (client: PGlite) => unknown;
    };
    const adapter = new PrismaPGlite(pglite);
    const client = new PrismaClient({
      adapter: adapter as NonNullable<
        ConstructorParameters<typeof PrismaClient>[0]["adapter"]
      >,
    });
    return { client, pglite };
  }

  const pool = new pg.Pool({ connectionString: databaseUrl });
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });
  return { client, pool };
}

export function getPrismaClient(): PrismaClient {
  const databaseUrl = resolveDatabaseUrl();

  if (
    globalForPrisma.__funwindoPrisma &&
    globalForPrisma.__funwindoDatabaseUrl === databaseUrl
  ) {
    return globalForPrisma.__funwindoPrisma;
  }

  const { client, pglite, pool } = createPrismaInstance(databaseUrl);
  globalForPrisma.__funwindoPrisma = client;
  globalForPrisma.__funwindoPglite = pglite;
  globalForPrisma.__funwindoPgPool = pool;
  globalForPrisma.__funwindoDatabaseUrl = databaseUrl;
  return client;
}

export function getPgliteInstance(): PGlite | undefined {
  return globalForPrisma.__funwindoPglite;
}

export async function disconnectPrisma(): Promise<void> {
  if (globalForPrisma.__funwindoPrisma) {
    await globalForPrisma.__funwindoPrisma.$disconnect();
    globalForPrisma.__funwindoPrisma = undefined;
  }
  if (globalForPrisma.__funwindoPglite) {
    await globalForPrisma.__funwindoPglite.close();
    globalForPrisma.__funwindoPglite = undefined;
  }
  if (globalForPrisma.__funwindoPgPool) {
    await globalForPrisma.__funwindoPgPool.end();
    globalForPrisma.__funwindoPgPool = undefined;
  }
  globalForPrisma.__funwindoDatabaseUrl = undefined;
}

/**
 * Lazy singleton Proxy so importing `@/lib/prisma` during Next.js build metadata
 * collection does not acquire a PGlite filesystem lock until a query executes.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export default prisma;
