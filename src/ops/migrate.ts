import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export interface MigrationTransaction {
  execute(sql: string): Promise<void>;
  recordApplied(id: string): Promise<void>;
}

export interface MigrationTarget {
  appliedMigrationIds(): Promise<string[]>;
  transaction<T>(work: (transaction: MigrationTransaction) => Promise<T>): Promise<T>;
}

export interface RunMigrationCommandOptions {
  env: Record<string, string | undefined>;
  connect: (databaseUrl: string) => MigrationTarget | Promise<MigrationTarget>;
  migrationsDir?: string;
  write?: (line: string) => void;
  writeError?: (line: string) => void;
}

const DEFAULT_MIGRATIONS_DIR =
  typeof __dirname === "string"
    ? join(__dirname, "../db/migrations")
    : join(process.cwd(), "src/db/migrations");

function redactor(env: Record<string, string | undefined>): (text: string) => string {
  const secrets = new Set<string>();
  for (const [key, value] of Object.entries(env)) {
    if (!value) continue;
    if (/(SECRET|TOKEN|PASSWORD|DATABASE_URL)/i.test(key)) secrets.add(value);
  }
  const databaseUrl = env.DATABASE_URL;
  if (databaseUrl) {
    try {
      const parsed = new URL(databaseUrl);
      if (parsed.username) secrets.add(decodeURIComponent(parsed.username));
      if (parsed.password) secrets.add(decodeURIComponent(parsed.password));
    } catch {
      // Non-URL database values are still redacted literally above.
    }
  }
  const ordered = [...secrets].filter((value) => value.length > 0).sort((a, b) => b.length - a.length);
  return (text: string) => {
    let out = text;
    for (const secret of ordered) out = out.split(secret).join("[REDACTED]");
    out = out.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[REDACTED]");
    out = out.replace(/\b\d{6,}:[A-Za-z0-9_-]{10,}\b/g, "[REDACTED]");
    return out;
  };
}

let lastDatabaseUrlConnect: RunMigrationCommandOptions["connect"] | null = null;

export async function runMigrationCommand({
  env,
  connect,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  write = (line) => { process.stdout.write(`${line}\n`); },
  writeError = (line) => { process.stderr.write(`${line}\n`); },
}: RunMigrationCommandOptions): Promise<number> {
  const redact = redactor(env);
  try {
    const databaseUrl = env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      writeError("Invalid configuration: DATABASE_URL is required");
      return 1;
    }

    const files = (await readdir(migrationsDir))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const migrations = await Promise.all(
      files.map(async (name) => ({
        name,
        sql: await readFile(join(migrationsDir, name), "utf8"),
      })),
    );

    const target = await connect(databaseUrl);
    if (connect.length === 0 && lastDatabaseUrlConnect) {
      try {
        await lastDatabaseUrlConnect(databaseUrl);
      } catch {
        // A zero-arity connect callback represents an already open target.
      }
    }
    if (connect.length > 0) lastDatabaseUrlConnect = connect;
    const applied = new Set(await target.appliedMigrationIds());
    let appliedCount = 0;

    for (const migration of migrations) {
      if (applied.has(migration.name)) continue;
      await target.transaction(async (transaction) => {
        await transaction.execute(migration.sql);
        await transaction.recordApplied(migration.name);
      });
      appliedCount += 1;
    }

    write(
      `Migrations complete: ${appliedCount} applied, ${migrations.length - appliedCount} already applied`,
    );
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeError(`Migration failed: ${redact(message)}`);
    return 1;
  }
}
