import type { AppConfig } from "./config";

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

export interface Logger {
  debug(event: string, fields?: Record<string, unknown>): void;
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

const REDACTED = "[REDACTED]";

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function thresholdFor(level: string): number {
  const normalized = level.trim().toLowerCase();
  return normalized in LEVEL_PRIORITY
    ? LEVEL_PRIORITY[normalized as LogLevel]
    : LEVEL_PRIORITY.info;
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[_\-\s]/g, "");
  if (
    normalized === "rawupdate" ||
    normalized === "update" ||
    normalized === "body" ||
    normalized === "requestbody" ||
    normalized === "responsebody" ||
    normalized === "headers" ||
    normalized === "text"
  ) {
    return true;
  }
  if (normalized.includes("phone")) return true;
  if (normalized.includes("title")) return true;
  if (
    normalized.includes("revision") &&
    (normalized.includes("text") || normalized.includes("content"))
  ) {
    return true;
  }
  if (normalized.includes("databaseurl") || normalized === "dburl") return true;
  if (
    normalized.includes("password") ||
    normalized.includes("passwd") ||
    normalized === "pwd" ||
    normalized.includes("credential")
  ) {
    return true;
  }
  if (normalized.includes("username")) return true;
  if (normalized.includes("token")) return true;
  if (normalized.includes("secret")) return true;
  if (normalized.includes("session")) return true;
  if (
    normalized.includes("authorization") ||
    normalized.includes("cookie") ||
    normalized === "auth"
  ) {
    return true;
  }
  return false;
}

function configuredSecrets(
  config: Pick<
    AppConfig,
    "databaseUrl" | "telegramBotToken" | "telegramWebhookSecret"
  >,
): string[] {
  const secrets = [
    config.databaseUrl,
    config.telegramBotToken,
    config.telegramWebhookSecret,
  ].filter((value): value is string => typeof value === "string" && value.length > 0);
  try {
    const parsed = new URL(config.databaseUrl);
    if (parsed.username) secrets.push(decodeURIComponent(parsed.username));
    if (parsed.password) secrets.push(decodeURIComponent(parsed.password));
  } catch {
    // Database URL may be an opaque test value; literal replacement above still applies.
  }
  return secrets;
}

function redactString(value: string, secrets: readonly string[]): string {
  let out = value;
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join(REDACTED);
  }
  out = out.replace(/postgres(?:ql)?:\/\/[^\s"'\`]+/gi, REDACTED);
  out = out.replace(/\b\d{6,}:[A-Za-z0-9_-]{10,}\b/g, REDACTED);
  out = out.replace(/Bearer\s+[^\s,;]+/gi, `Bearer ${REDACTED}`);
  out = out.replace(
    /\b(token|secret|session|sessiontoken|authtoken|password|passwd|pwd|authorization|cookie)\b\s*(?:[=:]|\s)\s*[^\s,;]{6,}/gi,
    `$1=${REDACTED}`,
  );
  out = out.replace(/\+\d{8,15}\b/g, REDACTED);
  out = out.replace(/\b\d{10,15}\b/g, REDACTED);
  return out;
}

function errorCodeOf(value: unknown): string | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const code = (value as { code?: unknown }).code;
  if (typeof code === "string" && code.length > 0) return code;
  if (typeof code === "number") return String(code);
  return undefined;
}

function redactValue(
  value: unknown,
  secrets: readonly string[],
  key?: string,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (key !== undefined && isSensitiveKey(key)) return REDACTED;
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value, secrets);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    const redacted: Record<string, unknown> = {
      name: value.name,
      message: redactString(value.message, secrets),
    };
    const code = errorCodeOf(value);
    if (code !== undefined) redacted.code = code;
    return redacted;
  }
  if (typeof value !== "object") return String(value);
  if (seen.has(value)) return "[Circular]";
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, secrets, undefined, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [childKey, childValue] of Object.entries(value)) {
    out[childKey] = redactValue(childValue, secrets, childKey, seen);
  }
  return out;
}

function emit(
  level: Exclude<LogLevel, "silent">,
  event: string,
  fields: Record<string, unknown> | undefined,
  options: {
    clock: { now(): Date };
    write: (line: string) => void;
    threshold: number;
    secrets: readonly string[];
  },
): void {
  if (LEVEL_PRIORITY[level] < options.threshold) return;
  const safeFields =
    fields && typeof fields === "object"
      ? (redactValue(fields, options.secrets) as Record<string, unknown>)
      : {};
  const errorCode = errorCodeOf((fields as { error?: unknown } | undefined)?.error);
  const time = options.clock.now().toISOString();
  const record: Record<string, unknown> = {
    time,
    level,
    event,
    ...safeFields,
  };
  record.time = time;
  record.level = level;
  record.event = event;
  if (record.errorCode === undefined && errorCode !== undefined) {
    record.errorCode = errorCode;
  }
  options.write(JSON.stringify(record));
}

export function createLogger({
  config,
  clock = { now: () => new Date() },
  write = (line: string) => {
    process.stdout.write(`${line}\n`);
  },
}: {
  config: Pick<
    AppConfig,
    "logLevel" | "databaseUrl" | "telegramBotToken" | "telegramWebhookSecret"
  >;
  clock?: { now(): Date };
  write?: (line: string) => void;
}): Logger {
  const threshold = thresholdFor(config.logLevel);
  const secrets = configuredSecrets(config as AppConfig);
  const options = { clock, write, threshold, secrets };
  return {
    debug(event, fields) {
      emit("debug", event, fields, options);
    },
    info(event, fields) {
      emit("info", event, fields, options);
    },
    warn(event, fields) {
      emit("warn", event, fields, options);
    },
    error(event, fields) {
      emit("error", event, fields, options);
    },
  };
}

export const createStructuredLogger = createLogger;
