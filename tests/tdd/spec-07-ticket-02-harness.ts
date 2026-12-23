import { parseConfig, type AppConfig } from "../../src/app/config";
import { VALID_ENV } from "./spec-03-ticket-01-harness";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DEFAULT_IP,
  SESSION_COOKIE,
  cleanupCreatedTempDirs,
  cookieValue,
  createWorld as createBaseWorld,
  findCookie,
  loginViaHttp,
  makeStateOrder,
  makeTempDir,
} from "./spec-04-ticket-02-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DEFAULT_IP,
  SESSION_COOKIE,
  cleanupCreatedTempDirs,
  cookieValue,
  findCookie,
  loginViaHttp,
  makeStateOrder,
};

export const FIXED_NOW = new Date("2026-06-20T08:30:00.000Z");

export const SENSITIVE = {
  botToken: "123456789:AAH_SECRET_BOT_TOKEN_VALUE_0123456789",
  webhookSecret: "WEBHOOK_SECRET_VALUE_abcdef123456",
  dbUser: "secret_db_user_42",
  dbPassword: "SECRET_DB_PASSWORD_98765",
  databaseUrl:
    "postgres://secret_db_user_42:SECRET_DB_PASSWORD_98765@database.internal:5432/open_science",
  phone: "+989121234567",
  phoneDigits: "989121234567",
  title: "عنوان بسیار محرمانهٔ پروپوزال",
  revisionText: "متن محرمانهٔ درخواست بازنگری",
  rawUpdateMarker: "RAW_TELEGRAM_UPDATE_BODY_SECRET_4242",
  sessionToken: "RAW_SESSION_TOKEN_SECRET_abcdef123456",
  loginToken: "RAW_LOGIN_TOKEN_SECRET_ghijkl789012",
} as const;

export function loggingEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    ...VALID_ENV,
    LOG_LEVEL: "debug",
    DATABASE_URL: SENSITIVE.databaseUrl,
    TELEGRAM_BOT_TOKEN: SENSITIVE.botToken,
    TELEGRAM_WEBHOOK_SECRET: SENSITIVE.webhookSecret,
    ...overrides,
  };
}

// Re-exported so the harness stays the single import seam for these tests.
export { VALID_ENV };

export async function loadLoggerModule(): Promise<any> {
  try {
    return await import("../../src/app/logger");
  } catch (error) {
    throw new Error(
      `Structured logger module is not implemented at src/app/logger.ts: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export interface CapturingLogger {
  logger: any;
  lines: string[];
  config: AppConfig;
  clock: { now(): Date };
  parsed(): any[];
  serialized(): string;
}

export async function createCapturingLogger(options: {
  env?: Record<string, string | undefined>;
  config?: AppConfig;
  clock?: { now(): Date };
} = {}): Promise<CapturingLogger> {
  const loggerModule = await loadLoggerModule();
  const factory = loggerModule.createLogger ?? loggerModule.createStructuredLogger;
  if (typeof factory !== "function") {
    throw new Error(
      "src/app/logger.ts must export createLogger({ config, clock, write })",
    );
  }
  const config = options.config ?? parseConfig(loggingEnv(options.env));
  const clock = options.clock ?? { now: () => FIXED_NOW };
  const lines: string[] = [];
  const logger = factory({
    config,
    clock,
    write: (line: string) => lines.push(line),
  });
  return {
    logger,
    lines,
    config,
    clock,
    parsed() {
      return lines.flatMap((line) =>
        line
          .split(/\r?\n/)
          .filter((part) => part.trim() !== "")
          .map((part) => {
            try {
              return JSON.parse(part);
            } catch {
              throw new Error(`Log line is not valid JSON: ${JSON.stringify(part)}`);
            }
          }),
      );
    },
    serialized() {
      return lines.join("\n");
    },
  };
}

export function assertNoSensitiveValues(
  serialized: string,
  values: readonly string[],
  expectFn: (actual: string, message?: string) => any,
): void {
  for (const value of values) {
    expectFn(serialized, `sensitive value leaked into logs: ${value}`).not.toContain(
      value,
    );
  }
}

export async function createLoggingWorld(
  options: {
    env?: Record<string, string | undefined>;
    tokens?: string[];
    initialNow?: Date;
    orders?: any[];
    payments?: any[];
    invoices?: any[];
  } = {},
) {
  const tempDir = makeTempDir();
  const env = {
    ...loggingEnv(options.env),
    TEMP_DIR: tempDir,
  };
  const base = createBaseWorld({ ...options, env });
  const capture = await createCapturingLogger({
    config: base.config,
    clock: base.clock,
  });
  const operations = createOperations({
    uow: base.uow,
    gateway: base.gateway,
    clock: base.clock,
    idSource: base.idSource,
    managerChatId: base.config.telegramManagerChatId,
    logger: capture.logger,
  } as any);
  const app = createServer({
    config: base.config,
    managerAuth: base.managerAuth,
    gateway: base.gateway,
    clock: base.clock,
    orders: base.orders,
    payments: base.payments,
    deliverables: base.deliverables,
    operations,
    logger: capture.logger,
  } as any);
  return {
    ...base,
    app,
    operations,
    logger: capture.logger,
    logs: capture,
    lines: capture.lines,
    parsedLogs: () => capture.parsed(),
    serializedLogs: () => capture.serialized(),
  };
}
