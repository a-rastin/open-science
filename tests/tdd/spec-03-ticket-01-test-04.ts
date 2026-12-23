import { describe, expect, it } from "vitest";
import { parseConfig } from "../../src/app/config";
import {
  DASHBOARD_BASE_URL,
  MANAGER_CHAT_ID,
  VALID_ENV,
} from "./spec-03-ticket-01-harness";

describe("spec-03-ticket-01 boot configuration validation", () => {
  it("parses a valid environment with default login challenge and session TTLs", () => {
    const { LOGIN_CHALLENGE_TTL_SECONDS, SESSION_TTL_SECONDS, ...env } = VALID_ENV;

    const config = parseConfig(env);

    expect(config).toMatchObject({
      telegramBotToken: VALID_ENV.TELEGRAM_BOT_TOKEN,
      telegramWebhookSecret: VALID_ENV.TELEGRAM_WEBHOOK_SECRET,
      telegramManagerChatId: MANAGER_CHAT_ID,
      telegramDeliveryChatId: VALID_ENV.TELEGRAM_DELIVERY_CHAT_ID,
      dashboardBaseUrl: DASHBOARD_BASE_URL,
      loginChallengeTtlSeconds: 600,
      sessionTtlSeconds: 604800,
    });
  });

  it("parses configured TTL values", () => {
    const config = parseConfig({
      ...VALID_ENV,
      LOGIN_CHALLENGE_TTL_SECONDS: "900",
      SESSION_TTL_SECONDS: "1200",
    });

    expect(config.loginChallengeTtlSeconds).toBe(900);
    expect(config.sessionTtlSeconds).toBe(1200);
  });

  for (const key of [
    "TELEGRAM_MANAGER_CHAT_ID",
    "DASHBOARD_BASE_URL",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_WEBHOOK_SECRET",
    "TELEGRAM_DELIVERY_CHAT_ID",
  ]) {
    it(`fails fast when ${key} is missing`, () => {
      const env = { ...VALID_ENV };
      delete env[key];

      expect(() => parseConfig(env)).toThrow(new RegExp(key));
    });
  }

  it("rejects blank required login configuration", () => {
    expect(() =>
      parseConfig({ ...VALID_ENV, TELEGRAM_MANAGER_CHAT_ID: "" }),
    ).toThrow(/TELEGRAM_MANAGER_CHAT_ID/);
    expect(() =>
      parseConfig({ ...VALID_ENV, DASHBOARD_BASE_URL: "   " }),
    ).toThrow(/DASHBOARD_BASE_URL/);
  });

  it("rejects an invalid login challenge TTL", () => {
    expect(() =>
      parseConfig({ ...VALID_ENV, LOGIN_CHALLENGE_TTL_SECONDS: "not-a-number" }),
    ).toThrow(/LOGIN_CHALLENGE_TTL_SECONDS/);
  });
});
