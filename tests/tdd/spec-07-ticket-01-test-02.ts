import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfig } from "../../src/app/config";

const ENV_EXAMPLE_PATH = resolve(process.cwd(), ".env.example");

interface EnvExampleEntry {
  key: string;
  value: string;
  comment: string;
}

interface ExpectedVariable {
  key: string;
  required: boolean;
  defaultValue?: string;
}

const EXPECTED_VARIABLES: ExpectedVariable[] = [
  { key: "NODE_ENV", required: true },
  { key: "PORT", required: true },
  { key: "DATABASE_URL", required: true },
  { key: "TELEGRAM_BOT_TOKEN", required: true },
  { key: "TELEGRAM_WEBHOOK_SECRET", required: true },
  { key: "TELEGRAM_MANAGER_CHAT_ID", required: true },
  { key: "TELEGRAM_DELIVERY_CHAT_ID", required: true },
  { key: "DASHBOARD_BASE_URL", required: true },
  { key: "SUPPORT_USERNAME", required: true },
  { key: "SUPPORT_EMAIL", required: true },
  { key: "CHANNEL_URL", required: true },
  { key: "TEMP_DIR", required: true },
  { key: "LOG_LEVEL", required: true },
  { key: "SCHEDULER_INTERVAL_MS", required: false, defaultValue: "5000" },
  { key: "LOGIN_CHALLENGE_TTL_SECONDS", required: false, defaultValue: "600" },
  { key: "SESSION_TTL_SECONDS", required: false, defaultValue: "604800" },
];

const PLACEHOLDER_MARKER =
  /(placeholder|replace|change|your|example|dummy|fake|todo|xxx|sample|test|here|bot[-_ ]?token|webhook[-_ ]?secret|password|secret|postgres|user|open_science|<[^>]+>|\.\.\.)/i;

function readEnvExample(): string {
  expect(
    existsSync(ENV_EXAMPLE_PATH),
    ".env.example must exist in the repository root",
  ).toBe(true);
  return readFileSync(ENV_EXAMPLE_PATH, "utf8");
}

function parseEnvExample(source: string): Map<string, EnvExampleEntry> {
  const entries = new Map<string, EnvExampleEntry>();
  let pendingComments: string[] = [];
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      pendingComments = [];
      continue;
    }
    if (line.startsWith("#")) {
      pendingComments.push(line.replace(/^#\s?/, ""));
      continue;
    }
    const match = /^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (!match) {
      pendingComments = [];
      continue;
    }
    const key = match[1];
    let remainder = match[2].trim();
    let inlineComment = "";
    if (remainder.startsWith('"') || remainder.startsWith("'")) {
      const quote = remainder[0];
      const end = remainder.indexOf(quote, 1);
      if (end !== -1) {
        const after = remainder.slice(end + 1).trim();
        if (after.startsWith("#")) inlineComment = after.slice(1).trim();
        remainder = remainder.slice(0, end + 1);
      }
    } else {
      const hash = remainder.indexOf(" #");
      if (hash !== -1) {
        inlineComment = remainder.slice(hash + 2).trim();
        remainder = remainder.slice(0, hash).trim();
      }
    }
    let value = remainder;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    const comment = [...pendingComments, inlineComment]
      .filter(Boolean)
      .join(" ");
    entries.set(key, { key, value, comment });
    pendingComments = [];
  }
  return entries;
}

function entryFor(
  entries: Map<string, EnvExampleEntry>,
  key: string,
): EnvExampleEntry {
  const entry = entries.get(key);
  expect(entry, `${key} must be documented in .env.example`).toBeDefined();
  if (!entry) throw new Error(`Missing ${key} in .env.example`);
  return entry;
}

function purposeText(comment: string, key: string): string {
  return comment
    .replace(new RegExp(key, "gi"), " ")
    .replace(
      /\b(required|mandatory|must be set|no default|optional|default|defaults to|defaults|default value|fallback|falls back to|when unset|when omitted)\b/gi,
      " ",
    )
    .replace(/\d+/g, " ")
    .replace(/[^A-Za-z\u0600-\u06FF]+/g, " ")
    .trim();
}

function looksLikeRealTelegramBotToken(value: string): boolean {
  return /^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(value) && !PLACEHOLDER_MARKER.test(value);
}

describe("spec-07-ticket-01 .env.example contract", () => {
  it("documents every environment variable with requirement status, default, and purpose", () => {
    const entries = parseEnvExample(readEnvExample());

    for (const variable of EXPECTED_VARIABLES) {
      const entry = entryFor(entries, variable.key);
      expect(entry.value, `${variable.key} must show an example or default value`).not.toBe(
        "",
      );
      expect(entry.comment, `${variable.key} must have a documenting comment`).not.toBe(
        "",
      );

      if (variable.required) {
        expect(
          entry.comment,
          `${variable.key} must be documented as required`,
        ).toMatch(/\b(required|mandatory|must be set|no default)\b/i);
      } else {
        expect(
          entry.comment,
          `${variable.key} must be documented as defaulted`,
        ).toMatch(/\b(default|optional|falls back)\b/i);
        expect(
          entry.value,
          `${variable.key} must show its documented default`,
        ).toBe(variable.defaultValue);
      }

      expect(
        purposeText(entry.comment, variable.key).length,
        `${variable.key} comment must describe its purpose`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("is a valid configuration example that parses with the documented defaults", () => {
    const entries = parseEnvExample(readEnvExample());
    const env: Record<string, string> = {};
    for (const [key, entry] of entries) env[key] = entry.value;

    const config = parseConfig(env);

    expect(config.schedulerIntervalMs).toBe(5000);
    expect(config.loginChallengeTtlSeconds).toBe(600);
    expect(config.sessionTtlSeconds).toBe(604800);
  });

  it("uses placeholder secret values and contains no real credentials", () => {
    const source = readEnvExample();
    const entries = parseEnvExample(source);

    const botToken = entryFor(entries, "TELEGRAM_BOT_TOKEN").value;
    expect(botToken).toMatch(PLACEHOLDER_MARKER);
    expect(looksLikeRealTelegramBotToken(botToken)).toBe(false);

    const webhookSecret = entryFor(entries, "TELEGRAM_WEBHOOK_SECRET").value;
    expect(webhookSecret).toMatch(PLACEHOLDER_MARKER);
    expect(webhookSecret).not.toMatch(/^[A-Za-z0-9_-]{32,}$/);

    const databaseUrlValue = entryFor(entries, "DATABASE_URL").value;
    let databaseUrl: URL;
    try {
      databaseUrl = new URL(databaseUrlValue);
    } catch {
      throw new Error("DATABASE_URL example must be a valid database URL");
    }
    expect(["postgres:", "postgresql:"]).toContain(databaseUrl.protocol);
    expect(databaseUrl.password).not.toBe("");
    expect(decodeURIComponent(databaseUrl.password)).toMatch(PLACEHOLDER_MARKER);

    for (const entry of entries.values()) {
      expect(
        looksLikeRealTelegramBotToken(entry.value),
        `${entry.key} must not contain a real Telegram bot token`,
      ).toBe(false);
    }
    expect(source).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/);
  });
});
