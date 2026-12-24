import { createHash } from "node:crypto";
import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";

export const FIXED_NOW = new Date("2026-06-15T09:00:00.000Z");
export const MANAGER_CHAT_ID = "900001";
export const DELIVERY_CHAT_ID = "-100900002";
export const DASHBOARD_BASE_URL = "https://manager.open-science.test";
export const MANAGER_RAW_TOKEN = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY";
export const DEFAULT_IP = "203.0.113.10";

export const VALID_ENV: Record<string, string> = {
  NODE_ENV: "test",
  PORT: "3000",
  DATABASE_URL: "postgres://postgres:postgres@localhost:5432/open_science",
  TELEGRAM_BOT_TOKEN: "123456789:TEST-BOT-TOKEN",
  TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret",
  TELEGRAM_MANAGER_CHAT_ID: MANAGER_CHAT_ID,
  TELEGRAM_DELIVERY_CHAT_ID: DELIVERY_CHAT_ID,
  DASHBOARD_BASE_URL,
  SUPPORT_USERNAME: "@open_science_support",
  SUPPORT_EMAIL: "support@open-science.test",
  CHANNEL_URL: "https://t.me/open_science_channel",
  TEMP_DIR: "/tmp/open-science-tests",
  SCHEDULER_INTERVAL_MS: "5000",
  LOGIN_CHALLENGE_TTL_SECONDS: "600",
  SESSION_TTL_SECONDS: "604800",
  LOG_LEVEL: "silent",
};

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export class FakeManagerAuthRepository {
  challenges: any[] = [];
  sessions: any[] = [];

  async insertChallenge(challenge: any) {
    if (this.challenges.some((row) => row.tokenHash === challenge.tokenHash)) {
      throw new Error("tokenHash must be unique");
    }
    this.challenges.push(structuredClone(challenge));
  }

  async insertSession(session: any) {
    if (this.sessions.some((row) => row.tokenHash === session.tokenHash)) {
      throw new Error("tokenHash must be unique");
    }
    this.sessions.push(structuredClone(session));
  }

  snapshot() {
    return structuredClone({ challenges: this.challenges, sessions: this.sessions });
  }

  restore(snapshot: { challenges: any[]; sessions: any[] }) {
    this.challenges = snapshot.challenges;
    this.sessions = snapshot.sessions;
  }
}

export class FakeOneTimeCodeSource {
  tokens: string[];
  calls = 0;

  constructor(tokens: string[] = []) {
    this.tokens = [...tokens];
  }

  next(): string {
    this.calls += 1;
    return this.tokens.shift() ?? `raw-challenge-token-${this.calls}_base64url`;
  }
}

export class FakeGateway {
  messages: any[] = [];
  attempts: any[] = [];
  sendError: Error | null = null;

  async sendMessage(input: any) {
    this.attempts.push(
      structuredClone({
        chatId: input.chatId,
        text: input.text,
        replyMarkup: input.replyMarkup,
        disableWebPagePreview: input.disableWebPagePreview,
      }),
    );
    if (this.sendError) throw this.sendError;
    this.messages.push(
      structuredClone({
        chatId: input.chatId,
        text: input.text,
        replyMarkup: input.replyMarkup,
        disableWebPagePreview: input.disableWebPagePreview,
      }),
    );
    return { messageId: this.messages.length };
  }
}

export class FakeIdSource {
  counter = 0;

  next(): string {
    this.counter += 1;
    return `00000000-0000-4000-8000-${String(this.counter).padStart(12, "0")}`;
  }
}

export function createClock(initial = FIXED_NOW) {
  let now = initial;
  return {
    now: () => now,
    set(value: Date) {
      now = value;
    },
    advanceMs(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

export interface TestWorldOptions {
  env?: Record<string, string | undefined>;
  tokens?: string[];
  initialNow?: Date;
}

export function createTestWorld(options: TestWorldOptions = {}) {
  const env = { ...VALID_ENV, ...(options.env ?? {}) };
  const config = parseConfig(env);
  const repository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? FIXED_NOW);
  const idSource = new FakeIdSource();
  const oneTimeCodeSource = new FakeOneTimeCodeSource(options.tokens ?? [MANAGER_RAW_TOKEN]);
  const gateway = new FakeGateway();
  const managerAuth = createManagerAuthentication({
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
  });
  return {
    app,
    config,
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    gateway,
    managerAuth,
  };
}

export function getLoginPage(app: any, remoteAddress = DEFAULT_IP) {
  return app.inject({ method: "GET", url: "/manager/login", remoteAddress });
}

export function postLoginRequest(app: any, remoteAddress = DEFAULT_IP) {
  return app.inject({
    method: "POST",
    url: "/manager/login/request",
    remoteAddress,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    payload: "",
  });
}
