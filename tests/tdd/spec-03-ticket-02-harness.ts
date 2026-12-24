import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import {
  DEFAULT_IP,
  DASHBOARD_BASE_URL,
  DELIVERY_CHAT_ID,
  FIXED_NOW,
  FakeGateway,
  FakeIdSource,
  MANAGER_CHAT_ID,
  VALID_ENV,
  createClock,
  getLoginPage,
  postLoginRequest,
  sha256Hex,
} from "./spec-03-ticket-01-harness";

export {
  DEFAULT_IP,
  DASHBOARD_BASE_URL,
  DELIVERY_CHAT_ID,
  FIXED_NOW,
  FakeGateway,
  FakeIdSource,
  MANAGER_CHAT_ID,
  VALID_ENV,
  createClock,
  getLoginPage,
  postLoginRequest,
  sha256Hex,
};

export const SESSION_COOKIE = "os_manager_session";

export class FakeOneTimeCodeSource {
  tokens: string[];
  calls = 0;

  constructor(tokens: string[] = []) {
    this.tokens = [...tokens];
  }

  next(): string {
    this.calls += 1;
    const provided = this.tokens.shift();
    if (provided !== undefined) return provided;
    return Buffer.alloc(32, 0x20 + (this.calls % 0x50)).toString("base64url");
  }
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

  async consumeChallenge(tokenHash: string, now: Date) {
    const row = this.challenges.find(
      (challenge) =>
        challenge.tokenHash === tokenHash &&
        challenge.usedAt === null &&
        now.getTime() < new Date(challenge.expiresAt).getTime(),
    );
    if (!row) return null;
    row.usedAt = new Date(now.getTime());
    return structuredClone(row);
  }

  async insertSession(session: any) {
    if (this.sessions.some((row) => row.tokenHash === session.tokenHash)) {
      throw new Error("tokenHash must be unique");
    }
    this.sessions.push(structuredClone(session));
  }

  async findSessionByTokenHash(tokenHash: string) {
    const row = this.sessions.find((session) => session.tokenHash === tokenHash);
    return row ? structuredClone(row) : null;
  }

  async deleteSessionByTokenHash(tokenHash: string) {
    this.sessions = this.sessions.filter((session) => session.tokenHash !== tokenHash);
  }

  snapshot() {
    return structuredClone({ challenges: this.challenges, sessions: this.sessions });
  }

  restore(snapshot: { challenges: any[]; sessions: any[] }) {
    this.challenges = structuredClone(snapshot.challenges);
    this.sessions = structuredClone(snapshot.sessions);
  }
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
  const oneTimeCodeSource = new FakeOneTimeCodeSource(options.tokens ?? []);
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

export function header(response: any, name: string): string | undefined {
  const headers = response?.headers ?? {};
  const key = Object.keys(headers).find(
    (candidate) => candidate.toLowerCase() === name.toLowerCase(),
  );
  if (!key) return undefined;
  const value = headers[key];
  return Array.isArray(value) ? value.join(", ") : value;
}

export function setCookieLines(response: any): string[] {
  const headers = response?.headers ?? {};
  const key = Object.keys(headers).find(
    (candidate) => candidate.toLowerCase() === "set-cookie",
  );
  if (!key) return [];
  const value = headers[key];
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

export function findCookie(response: any, name: string): string | undefined {
  return setCookieLines(response).find(
    (line) => line.split("=")[0].trim().toLowerCase() === name.toLowerCase(),
  );
}

export function cookieValue(line: string | undefined): string {
  if (!line) return "";
  const separator = line.indexOf("=");
  if (separator === -1) return "";
  return line.slice(separator + 1).split(";")[0].trim();
}

export function getWithSession(
  app: any,
  url: string,
  rawSessionToken: string,
  extraHeaders: Record<string, string> = {},
) {
  return app.inject({
    method: "GET",
    url,
    remoteAddress: DEFAULT_IP,
    headers: {
      cookie: `${SESSION_COOKIE}=${rawSessionToken}`,
      ...extraHeaders,
    },
  });
}

export function postForm(
  app: any,
  url: string,
  fields: Record<string, string>,
  options: { cookie?: string; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
    ...(options.headers ?? {}),
  };
  if (options.cookie) headers.cookie = options.cookie;
  return app.inject({
    method: "POST",
    url,
    remoteAddress: DEFAULT_IP,
    headers,
    payload: new URLSearchParams(fields).toString(),
  });
}

export async function createChallengeForTest(world: ReturnType<typeof createTestWorld>) {
  const result = await world.managerAuth.createChallenge();
  return result.rawToken;
}

export async function verifyChallengeForTest(
  world: ReturnType<typeof createTestWorld>,
) {
  const rawToken = await createChallengeForTest(world);
  return world.managerAuth.verifyChallenge(rawToken);
}

export async function loginViaHttp(world: ReturnType<typeof createTestWorld>) {
  const rawToken = await createChallengeForTest(world);
  const verifyResponse = await world.app.inject({
    method: "POST",
    url: "/manager/login/verify",
    payload: new URLSearchParams({ token: rawToken }).toString(),
    remoteAddress: DEFAULT_IP,
  });
  const cookieLine = findCookie(verifyResponse, SESSION_COOKIE);
  const rawSessionToken = cookieValue(cookieLine);
  const session = world.repository.sessions.at(-1);
  return {
    rawToken,
    verifyResponse,
    cookieLine,
    rawSessionToken,
    csrfToken: session?.csrfToken ?? "",
    session,
  };
}

export function authRefusal(response: any): "redirect" | "refused" {
  const status = response.statusCode;
  if (status >= 300 && status < 400) {
    const location = header(response, "location");
    if (!location) throw new Error("redirect response is missing Location header");
    const pathname = new URL(location, "http://localhost").pathname;
    if (pathname !== "/manager/login") {
      throw new Error(`expected redirect to /manager/login, got ${pathname}`);
    }
    return "redirect";
  }
  if (status === 401 || status === 403) return "refused";
  throw new Error(`expected /manager refusal, got status ${status}`);
}
