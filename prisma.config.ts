import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile();
} catch {
  // .env may not exist in CI or container runtimes
}

const rawDatabaseUrl = process.env.DATABASE_URL ?? "";
const cliDatasourceUrl =
  rawDatabaseUrl.startsWith("postgresql://") ||
  rawDatabaseUrl.startsWith("postgres://")
    ? rawDatabaseUrl
    : "postgresql://localhost:5432/funwindo";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: cliDatasourceUrl,
  },
});
