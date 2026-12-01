import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");

const IDEMPOTENT_PG_CODES = new Set([
  "42710", // duplicate_object (enum type, constraint)
  "42P07", // duplicate_table (table, index)
  "42701", // duplicate_column
  "42P06", // duplicate_schema
]);

function loadEnvIfNeeded() {
  if (!process.env.DATABASE_URL && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(path.join(PROJECT_ROOT, ".env"));
    } catch {
      // .env is optional
    }
  }
}

export function generatePrismaSchemaSql(schemaPath = "prisma/schema.prisma") {
  const prismaCliPath = path.join(
    PROJECT_ROOT,
    "node_modules",
    "prisma",
    "build",
    "index.js",
  );

  const rawOutput = execFileSync(
    process.execPath,
    [
      prismaCliPath,
      "migrate",
      "diff",
      "--from-empty",
      "--to-schema",
      schemaPath,
      "--script",
    ],
    {
      cwd: PROJECT_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  return rawOutput
    .split(/\r?\n/)
    .filter(
      (line) =>
        !line.startsWith("Loaded Prisma config") &&
        !line.startsWith("Prisma schema loaded"),
    )
    .join("\n");
}

export function splitSqlStatements(sql) {
  const statements = [];
  let current = "";
  let inSingleQuote = false;
  let inLineComment = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      current += ch;
      if (ch === "\n") {
        inLineComment = false;
      }
      continue;
    }

    if (!inSingleQuote && ch === "-" && next === "-") {
      inLineComment = true;
      current += ch;
      continue;
    }

    if (ch === "'") {
      current += ch;
      if (inSingleQuote && next === "'") {
        current += next;
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (!inSingleQuote && ch === ";") {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = "";
      continue;
    }

    current += ch;
  }

  const trailing = current.trim();
  if (trailing.length > 0) {
    statements.push(trailing);
  }

  return statements;
}

export async function syncPgliteDatabase(db, sql) {
  const statements = splitSqlStatements(sql);
  let applied = 0;
  let skipped = 0;

  for (const stmt of statements) {
    const withoutComments = stmt
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .trim();

    if (!withoutComments) {
      continue;
    }

    try {
      await db.exec(`${withoutComments};`);
      applied += 1;
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String(error.code)
          : "";
      if (IDEMPOTENT_PG_CODES.has(code)) {
        skipped += 1;
        continue;
      }
      throw error;
    }
  }

  return { applied, skipped };
}

function resolvePgliteDir(args) {
  const dirFlagIndex = args.indexOf("--dir");
  if (dirFlagIndex !== -1 && args[dirFlagIndex + 1]) {
    const argDir = args[dirFlagIndex + 1];
    return path.isAbsolute(argDir)
      ? argDir
      : path.resolve(PROJECT_ROOT, argDir);
  }

  const dbUrl = process.env.DATABASE_URL ?? "pglite://./prisma/pglite-data";
  if (dbUrl.startsWith("pglite://")) {
    const raw = dbUrl.slice("pglite://".length);
    if (raw && raw !== "memory" && raw !== "memory://" && raw !== ":memory:") {
      return path.isAbsolute(raw) ? raw : path.resolve(PROJECT_ROOT, raw);
    }
  }

  return path.resolve(PROJECT_ROOT, "prisma", "pglite-data");
}

async function main() {
  loadEnvIfNeeded();
  const args = process.argv.slice(2);
  const reset = args.includes("--reset");
  const dataDir = resolvePgliteDir(args);

  if (reset && fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  fs.mkdirSync(dataDir, { recursive: true });

  const sql = generatePrismaSchemaSql();
  const db = new PGlite(dataDir);

  try {
    const { applied, skipped } = await syncPgliteDatabase(db, sql);
    const tablesResult = await db.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name;`,
    );
    const tableNames = tablesResult.rows.map((row) => row.table_name);
    console.log(
      `[db-sync-pglite] Synced ${dataDir}: ${applied} statements applied, ${skipped} already present.`,
    );
    console.log(
      `[db-sync-pglite] Public tables (${tableNames.length}): ${tableNames.join(", ")}`,
    );
  } finally {
    await db.close();
  }
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isEntrypoint) {
  main().catch((err) => {
    console.error("[db-sync-pglite] Failed:", err);
    process.exit(1);
  });
}
