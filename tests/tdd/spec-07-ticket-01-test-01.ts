import { describe, expect, it } from "vitest";
import { parseConfig } from "../../src/app/config";
import { VALID_ENV } from "./spec-03-ticket-01-harness";

const REQUIRED_VARIABLES = [
  "NODE_ENV",
  "PORT",
  "DATABASE_URL",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
  "TELEGRAM_MANAGER_CHAT_ID",
  "TELEGRAM_DELIVERY_CHAT_ID",
  "DASHBOARD_BASE_URL",
  "SUPPORT_USERNAME",
  "SUPPORT_EMAIL",
  "CHANNEL_URL",
  "TEMP_DIR",
  "LOG_LEVEL",
] as const;

const NUMERIC_VARIABLES = [
  "PORT",
  "SCHEDULER_INTERVAL_MS",
  "LOGIN_CHALLENGE_TTL_SECONDS",
  "SESSION_TTL_SECONDS",
] as const;

const INVALID_NUMBERS = ["0", "-1", "1.5", "abc", "1e3", "0x10"];

function without(
  env: Record<string, string>,
  key: string,
): Record<string, string | undefined> {
  const copy: Record<string, string | undefined> = { ...env };
  delete copy[key];
  return copy;
}

function withoutKeys(
  env: Record<string, string>,
  keys: readonly string[],
): Record<string, string | undefined> {
  const copy: Record<string, string | undefined> = { ...env };
  for (const key of keys) delete copy[key];
  return copy;
}

function parseError(env: Record<string, string | undefined>): Error {
  try {
    parseConfig(env);
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error("Expected configuration parsing to fail");
}

describe("spec-07-ticket-01 configuration contract", () => {
  it("parses the complete environment contract with configured values", () => {
    const config = parseConfig({
      ...VALID_ENV,
      NODE_ENV: "production",
      PORT: "8080",
      DATABASE_URL: "postgres://app_user:db-pass@database.internal:5432/open_science",
      TELEGRAM_BOT_TOKEN: "123456789:configured-bot-token",
      TELEGRAM_WEBHOOK_SECRET: "configured-webhook-secret",
      TELEGRAM_MANAGER_CHAT_ID: "900001",
      TELEGRAM_DELIVERY_CHAT_ID: "-100900002",
      DASHBOARD_BASE_URL: "https://manager.example.test",
      SUPPORT_USERNAME: "@support",
      SUPPORT_EMAIL: "support@example.test",
      CHANNEL_URL: "https://t.me/channel",
      TEMP_DIR: "/var/tmp/open-science",
      SCHEDULER_INTERVAL_MS: "2500",
      LOGIN_CHALLENGE_TTL_SECONDS: "900",
      SESSION_TTL_SECONDS: "1200",
      LOG_LEVEL: "info",
    });

    expect(config).toEqual({
      nodeEnv: "production",
      port: 8080,
      databaseUrl: "postgres://app_user:db-pass@database.internal:5432/open_science",
      telegramBotToken: "123456789:configured-bot-token",
      telegramWebhookSecret: "configured-webhook-secret",
      telegramManagerChatId: "900001",
      telegramDeliveryChatId: "-100900002",
      dashboardBaseUrl: "https://manager.example.test",
      supportUsername: "@support",
      supportEmail: "support@example.test",
      channelUrl: "https://t.me/channel",
      tempDir: "/var/tmp/open-science",
      schedulerIntervalMs: 2500,
      loginChallengeTtlSeconds: 900,
      sessionTtlSeconds: 1200,
      logLevel: "info",
    });
  });

  it("defaults scheduler interval, login challenge TTL, and session TTL when unset", () => {
    const config = parseConfig(
      withoutKeys(VALID_ENV, [
        "SCHEDULER_INTERVAL_MS",
        "LOGIN_CHALLENGE_TTL_SECONDS",
        "SESSION_TTL_SECONDS",
      ]),
    );

    expect(config.schedulerIntervalMs).toBe(5000);
    expect(config.loginChallengeTtlSeconds).toBe(600);
    expect(config.sessionTtlSeconds).toBe(604800);
  });

  for (const key of REQUIRED_VARIABLES) {
    it(`fails fast naming ${key} when missing or blank`, () => {
      const missing = parseError(without(VALID_ENV, key));
      expect(missing.message).toContain(key);

      const blank = parseError({ ...VALID_ENV, [key]: "   " });
      expect(blank.message).toContain(key);
    });
  }

  for (const key of NUMERIC_VARIABLES) {
    it(`rejects non-positive and non-whole-integer ${key} values`, () => {
      for (const value of INVALID_NUMBERS) {
        const error = parseError({ ...VALID_ENV, [key]: value });
        expect(error.message, `${key}=${JSON.stringify(value)}`).toContain(key);
      }
    });
  }

  it("accepts http and https dashboard base URLs", () => {
    for (const url of [
      "http://manager.example.test",
      "https://manager.example.test",
      "https://manager.example.test/manager",
    ]) {
      expect(
        parseConfig({ ...VALID_ENV, DASHBOARD_BASE_URL: url }).dashboardBaseUrl,
      ).toBe(url);
    }
  });

  it("rejects non-URL and non-http/https dashboard base URLs", () => {
    for (const value of [
      "manager.example.test",
      "ftp://manager.example.test",
      "javascript:alert(1)",
      "https://",
      "//manager.example.test",
      "not a url",
    ]) {
      const error = parseError({ ...VALID_ENV, DASHBOARD_BASE_URL: value });
      expect(error.message, `DASHBOARD_BASE_URL=${JSON.stringify(value)}`).toContain(
        "DASHBOARD_BASE_URL",
      );
    }
  });

  it("never echoes secret values or malformed values in validation errors", () => {
    const botToken = "999999999:SUPER_SECRET_TELEGRAM_BOT_TOKEN";
    const webhookSecret = "SUPER_SECRET_WEBHOOK_VALUE";
    const databasePassword = "SUPER_SECRET_DATABASE_PASSWORD";
    const secretEnv = {
      ...VALID_ENV,
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_WEBHOOK_SECRET: webhookSecret,
      DATABASE_URL: `postgres://app_user:${databasePassword}@db:5432/open_science`,
    };
    const secrets = [botToken, webhookSecret, databasePassword];

    const cases: Array<{
      key: string;
      env: Record<string, string | undefined>;
      offendingValue?: string;
    }> = [
      {
        key: "TELEGRAM_BOT_TOKEN",
        env: without(secretEnv, "TELEGRAM_BOT_TOKEN"),
      },
      {
        key: "DATABASE_URL",
        env: without(secretEnv, "DATABASE_URL"),
      },
      {
        key: "PORT",
        env: { ...secretEnv, PORT: `not-a-port-${botToken}` },
        offendingValue: `not-a-port-${botToken}`,
      },
      {
        key: "SESSION_TTL_SECONDS",
        env: { ...secretEnv, SESSION_TTL_SECONDS: `not-a-ttl-${webhookSecret}` },
        offendingValue: `not-a-ttl-${webhookSecret}`,
      },
      {
        key: "DASHBOARD_BASE_URL",
        env: { ...secretEnv, DASHBOARD_BASE_URL: `not a url ${databasePassword}` },
        offendingValue: `not a url ${databasePassword}`,
      },
    ];

    for (const testCase of cases) {
      const error = parseError(testCase.env);
      expect(error.message).toContain(testCase.key);
      for (const secret of secrets) {
        expect(error.message, `${testCase.key} error echoed a secret`).not.toContain(
          secret,
        );
      }
      if (testCase.offendingValue) {
        expect(error.message).not.toContain(testCase.offendingValue);
      }
    }
  });
});
