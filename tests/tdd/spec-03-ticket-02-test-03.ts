import { describe, expect, it } from "vitest";
import {
  DEFAULT_IP,
  FIXED_NOW,
  SESSION_COOKIE,
  cookieValue,
  createChallengeForTest,
  createTestWorld,
  findCookie,
  header,
  sha256Hex,
} from "./spec-03-ticket-02-harness";

export const CHALLENGE_TOKEN = Buffer.alloc(32, 0x33).toString("base64url");

function verifyLink(token: string): string {
  return `/manager/login/verify?token=${encodeURIComponent(token)}`;
}

function expectAuthError(response: any) {
  expect(response.statusCode).not.toBe(404);
  expect(response.statusCode).toBeLessThan(500);
  expect(response.statusCode < 300 || response.statusCode >= 400).toBe(true);
  expect(header(response, "content-type")).toMatch(/text\/html/i);
  expect(response.body).toMatch(/dir=["']rtl["']/i);
  expect(response.body).toMatch(/[\u0600-\u06FF]/);
  expect(findCookie(response, SESSION_COOKIE)).toBeUndefined();
  expect(header(response, "referrer-policy")).toBe("no-referrer");
  expect(header(response, "x-content-type-options")).toBe("nosniff");
}

describe("spec-03-ticket-02 manager login verification", () => {
  it("shows a confirmation form without consuming the challenge when a preview opens the link", async () => {
    const world = createTestWorld({ tokens: [CHALLENGE_TOKEN] });
    await createChallengeForTest(world);
    const page = await world.app.inject({ method: "GET", url: verifyLink(CHALLENGE_TOKEN) });

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('<form method="post" action="/manager/login/verify">');
    expect(page.body).toContain(`name="token" value="${CHALLENGE_TOKEN}"`);
    expect(header(page, "cache-control")).toBe("no-store");
    expect(findCookie(page, SESSION_COOKIE)).toBeUndefined();
    expect(world.repository.challenges[0].usedAt).toBeNull();
    expect(world.repository.sessions).toHaveLength(0);
  });

  it("consumes a valid challenge, creates a hashed session, sets the secure cookie, and redirects to /manager/orders", async () => {
    const world = createTestWorld({ tokens: [CHALLENGE_TOKEN] });
    await createChallengeForTest(world);

    const response = await world.app.inject({
      method: "POST",
      url: "/manager/login/verify",
      payload: Buffer.from(new URLSearchParams({ token: CHALLENGE_TOKEN }).toString()),
      remoteAddress: DEFAULT_IP,
    });

    expect(response.statusCode).toBeGreaterThanOrEqual(300);
    expect(response.statusCode).toBeLessThan(400);
    const location = header(response, "location");
    expect(location).toBeTruthy();
    expect(new URL(location!, "http://localhost").pathname).toBe("/manager/orders");

    const cookieLine = findCookie(response, SESSION_COOKIE);
    expect(cookieLine).toBeTruthy();
    expect(cookieLine).toMatch(/HttpOnly/i);
    expect(cookieLine).toMatch(/Secure/i);
    expect(cookieLine).toMatch(/SameSite=Lax/i);
    expect(cookieLine).toMatch(/Path=\//i);
    expect(cookieLine).toMatch(/Max-Age=604800\b/i);

    const rawSessionToken = cookieValue(cookieLine);
    expect(rawSessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(rawSessionToken, "base64url")).toHaveLength(32);

    expect(world.repository.challenges).toHaveLength(1);
    expect(world.repository.challenges[0].usedAt).toEqual(FIXED_NOW);
    expect(world.repository.sessions).toHaveLength(1);

    const session = world.repository.sessions[0];
    expect(session).toMatchObject({
      tokenHash: sha256Hex(rawSessionToken),
      createdAt: FIXED_NOW,
      expiresAt: new Date(FIXED_NOW.getTime() + 604800 * 1000),
    });
    expect(session.csrfToken).toBeTruthy();
    expect(session.tokenHash).not.toBe(rawSessionToken);
    expect(JSON.stringify(world.repository.sessions)).not.toContain(rawSessionToken);
  });

  it("uses the configured SESSION_TTL_SECONDS for cookie Max-Age and stored expiry", async () => {
    const world = createTestWorld({
      env: { SESSION_TTL_SECONDS: "3600" },
    });
    const rawToken = await createChallengeForTest(world);

    const response = await world.app.inject({
      method: "POST",
      url: "/manager/login/verify",
      payload: new URLSearchParams({ token: rawToken }).toString(),
      remoteAddress: DEFAULT_IP,
    });

    expect(response.statusCode).toBeGreaterThanOrEqual(300);
    expect(response.statusCode).toBeLessThan(400);
    const cookieLine = findCookie(response, SESSION_COOKIE);
    expect(cookieLine).toBeTruthy();
    expect(cookieLine).toMatch(/Max-Age=3600\b/i);
    expect(world.repository.sessions).toHaveLength(1);
    expect(world.repository.sessions[0].expiresAt).toEqual(
      new Date(FIXED_NOW.getTime() + 3600 * 1000),
    );
  });

  it("renders a Persian AUTH_INVALID error and sets no cookie or session for an unknown token", async () => {
    const world = createTestWorld();

    const response = await world.app.inject({
      method: "POST",
      url: "/manager/login/verify",
      payload: new URLSearchParams({ token: "unknown-login-token" }).toString(),
      remoteAddress: DEFAULT_IP,
    });

    expectAuthError(response);
    expect(world.repository.challenges).toHaveLength(0);
    expect(world.repository.sessions).toHaveLength(0);
  });

  it("rejects an expired token without marking the challenge used or setting a cookie", async () => {
    const world = createTestWorld({ tokens: [CHALLENGE_TOKEN] });
    await createChallengeForTest(world);
    world.clock.advanceMs(600_000 + 1);

    const response = await world.app.inject({
      method: "POST",
      url: "/manager/login/verify",
      payload: new URLSearchParams({ token: CHALLENGE_TOKEN }).toString(),
      remoteAddress: DEFAULT_IP,
    });

    expectAuthError(response);
    expect(world.repository.challenges).toHaveLength(1);
    expect(world.repository.challenges[0].usedAt).toBeNull();
    expect(world.repository.sessions).toHaveLength(0);
  });

  it("rejects a replayed token with a Persian error and no new session or cookie", async () => {
    const world = createTestWorld({ tokens: [CHALLENGE_TOKEN] });
    await createChallengeForTest(world);

    const first = await world.app.inject({
      method: "POST",
      url: "/manager/login/verify",
      payload: new URLSearchParams({ token: CHALLENGE_TOKEN }).toString(),
      remoteAddress: DEFAULT_IP,
    });
    expect(first.statusCode).toBeGreaterThanOrEqual(300);
    expect(first.statusCode).toBeLessThan(400);
    expect(world.repository.sessions).toHaveLength(1);

    world.clock.advanceMs(1000);
    const replay = await world.app.inject({
      method: "POST",
      url: "/manager/login/verify",
      payload: new URLSearchParams({ token: CHALLENGE_TOKEN }).toString(),
      remoteAddress: DEFAULT_IP,
    });

    expectAuthError(replay);
    expect(world.repository.sessions).toHaveLength(1);
    expect(world.repository.challenges[0].usedAt).toEqual(FIXED_NOW);
  });
});
