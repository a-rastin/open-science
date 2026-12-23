import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VALID_ENV } from "./spec-03-ticket-01-harness";

export { VALID_ENV };

export const MIGRATIONS_DIR = join(
  process.cwd(),
  "src",
  "db",
  "migrations",
);

export const EXPECTED_PERSISTENT_TABLES = [
  "customers",
  "customer_chat_bindings",
  "telegram_updates",
  "bot_conversations",
  "orders",
  "invoices",
  "payments",
  "deliverables",
  "revision_requests",
  "order_revision_entitlements",
  "manager_login_challenges",
  "manager_sessions",
  "jobs",
] as const;

export const TICKET_SECRETS = {
  botToken: "987654321:TICKET05_SECRET_BOT_TOKEN_abcdef",
  webhookSecret: "TICKET05_SECRET_WEBHOOK_VALUE_1234567890",
  databasePassword: "TICKET05_SECRET_DB_PASSWORD",
  databaseUrl:
    "postgres://os_user:TICKET05_SECRET_DB_PASSWORD@database.internal:5432/open_science",
} as const;

export const ALLOWED_UPDATES = [
  "message",
  "callback_query",
  "pre_checkout_query",
] as const;

export function ticketEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    ...VALID_ENV,
    DATABASE_URL: TICKET_SECRETS.databaseUrl,
    TELEGRAM_BOT_TOKEN: TICKET_SECRETS.botToken,
    TELEGRAM_WEBHOOK_SECRET: TICKET_SECRETS.webhookSecret,
    DASHBOARD_BASE_URL: "https://manager.example.test",
    ...overrides,
  };
}

const createdWorkspaces: string[] = [];

export function createMigrationsWorkspace(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "open-science-spec07-t05-"));
  createdWorkspaces.push(root);
  const migrationsDir = join(root, "migrations");
  mkdirSync(migrationsDir, { recursive: true });
  for (const [name, sql] of Object.entries(files)) {
    writeFileSync(join(migrationsDir, name), sql, "utf8");
  }
  return { root, migrationsDir };
}

export function writeMigration(
  migrationsDir: string,
  fileName: string,
  sql: string,
): void {
  writeFileSync(join(migrationsDir, fileName), sql, "utf8");
}

export function cleanupMigrationsWorkspaces(): void {
  while (createdWorkspaces.length > 0) {
    const root = createdWorkspaces.pop()!;
    rmSync(root, { recursive: true, force: true });
  }
}

export function repositoryMigrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

export function readRepositoryMigration(fileName: string): string {
  return readFileSync(join(MIGRATIONS_DIR, fileName), "utf8");
}

export interface OutputCapture {
  stdout: string[];
  stderr: string[];
  write: (line: string) => void;
  writeError: (line: string) => void;
  text: () => string;
}

export function createOutputCapture(): OutputCapture {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout,
    stderr,
    write: (line: string) => stdout.push(String(line)),
    writeError: (line: string) => stderr.push(String(line)),
    text: () => [...stdout, ...stderr].join("\n"),
  };
}

export interface MigrationTransaction {
  execute(sql: string): Promise<void>;
  recordApplied(id: string): Promise<void>;
}

export interface MigrationTarget {
  appliedMigrationIds(): Promise<string[]>;
  transaction<T>(
    work: (transaction: MigrationTransaction) => Promise<T>,
  ): Promise<T>;
}

// Fake migration-target seam. Each transaction buffers executed SQL and
// recorded ids; rollback discards the buffer, while commit persists both.
export class FakeMigrationTarget implements MigrationTarget {
  applied: string[] = [];
  committedStatements: string[] = [];
  calls: Array<Record<string, unknown>> = [];
  failExecuteWhenSqlIncludes: string | null = null;
  failRecordWhenId: string | null = null;

  async appliedMigrationIds(): Promise<string[]> {
    this.calls.push({ type: "applied-ids" });
    return [...this.applied];
  }

  async transaction<T>(
    work: (transaction: MigrationTransaction) => Promise<T>,
  ): Promise<T> {
    this.calls.push({ type: "begin" });
    const pendingStatements: string[] = [];
    const pendingIds: string[] = [];
    try {
      const result = await work({
        execute: async (sql: string) => {
          this.calls.push({ type: "execute", sql });
          if (
            this.failExecuteWhenSqlIncludes !== null &&
            sql.includes(this.failExecuteWhenSqlIncludes)
          ) {
            pendingStatements.push(`PARTIAL:${sql}`);
            throw new Error(
              `simulated migration failure: ${this.failExecuteWhenSqlIncludes}`,
            );
          }
          pendingStatements.push(sql);
        },
        recordApplied: async (id: string) => {
          this.calls.push({ type: "record", id });
          if (this.failRecordWhenId === id) {
            throw new Error(`simulated record failure: ${id}`);
          }
          pendingIds.push(id);
        },
      });
      this.committedStatements.push(...pendingStatements);
      for (const id of pendingIds) {
        if (!this.applied.includes(id)) this.applied.push(id);
      }
      this.calls.push({ type: "commit" });
      return result;
    } catch (error) {
      this.calls.push({ type: "rollback" });
      throw error;
    }
  }
}

export type MigrationCommand = (options: {
  env: Record<string, string | undefined>;
  connect: (databaseUrl: string) =>
    | MigrationTarget
    | Promise<MigrationTarget>;
  migrationsDir?: string;
  write?: (line: string) => void;
  writeError?: (line: string) => void;
}) => Promise<number>;

export async function loadMigrationModule(): Promise<any> {
  try {
    return await import("../../src/ops/migrate");
  } catch (error) {
    throw new Error(
      `Migration command is not implemented at src/ops/migrate.ts: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export async function loadMigrationCommand(): Promise<MigrationCommand> {
  const module = await loadMigrationModule();
  const command = module.runMigrationCommand;
  if (typeof command !== "function") {
    throw new Error(
      "src/ops/migrate.ts must export runMigrationCommand({ env, connect, migrationsDir?, write?, writeError? }) returning Promise<number> exit code",
    );
  }
  return command as MigrationCommand;
}

export type SetWebhookCommand = (options: {
  env: Record<string, string | undefined>;
  write?: (line: string) => void;
  writeError?: (line: string) => void;
}) => Promise<number>;

export async function loadSetWebhookModule(): Promise<any> {
  try {
    return await import("../../src/ops/set-webhook");
  } catch (error) {
    throw new Error(
      `Webhook registration command is not implemented at src/ops/set-webhook.ts: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export async function loadSetWebhookCommand(): Promise<SetWebhookCommand> {
  const module = await loadSetWebhookModule();
  const command = module.runSetWebhookCommand;
  if (typeof command !== "function") {
    throw new Error(
      "src/ops/set-webhook.ts must export runSetWebhookCommand({ env, write?, writeError? }) returning Promise<number> exit code",
    );
  }
  return command as SetWebhookCommand;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function requestUrl(input: unknown): string {
  if (typeof input === "string") return input;
  if (input && typeof input === "object" && "url" in input) {
    return String((input as { url: unknown }).url);
  }
  return String(input);
}

export function parseRequestBody(body: unknown): Record<string, unknown> {
  if (typeof body === "string") return JSON.parse(body);
  if (body instanceof Uint8Array) {
    return JSON.parse(new TextDecoder().decode(body));
  }
  if (body && typeof body === "object") return body as Record<string, unknown>;
  throw new Error(`Unexpected request body: ${String(body)}`);
}
