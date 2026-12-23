import { describe, expect, it } from "vitest";
import {
  DEFAULT_IP,
  SESSION_COOKIE,
  authRefusal,
  createTestWorld,
  findCookie,
  getLoginPage,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
  setCookieLines,
  cookieValue,
} from "./spec-03-ticket-02-harness";

function sessionCookie(rawSessionToken: string): string {
  return `${SESSION_COOKIE}=${rawSessionToken}`;
}

async function loggedInWorld() {
  const world = createTestWorld();
  const first = await loginViaHttp(world);
  expect(first.verifyResponse.statusCode).toBeGreaterThanOrEqual(300);
  expect(first.verifyResponse.statusCode).toBeLessThan(400);
  expect(first.rawSessionToken).toBeTruthy();
  expect(first.csrfToken).toBeTruthy();
  return { world, login: first, cookie: sessionCookie(first.rawSessionToken) };
}

describe("spec-03-ticket-02 CSRF protection and logout", () => {
  it("refuses logout without a valid session even when a csrf_token is present", async () => {
    const world = createTestWorld();

    const response = await postForm(world.app, "/manager/logout", {
      csrf_token: "any-token",
    });

    authRefusal(response);
    expect(findCookie(response, SESSION_COOKIE)).toBeUndefined();
    expect(world.repository.sessions).toHaveLength(0);
  });

  it("rejects logout with missing or wrong csrf_token with a Persian error and changes no session or cookie", async () => {
    const { world, login, cookie } = await loggedInWorld();
    const csrf = login.csrfToken;
    const before = world.repository.snapshot();

    const badPayloads: Array<Record<string, string>> = [
      {},
      { csrf_token: "" },
      { csrf_token: "wrong-token" },
      { csrf_token: "x".repeat(csrf.length) },
      { csrf_token: csrf.slice(0, -1) + (csrf.endsWith("A") ? "B" : "A") },
    ];

    for (const payload of badPayloads) {
      const response = await postForm(world.app, "/manager/logout", payload, { cookie });

      expect(response.statusCode).not.toBe(404);
      expect(response.statusCode).toBeLessThan(500);
      expect(response.statusCode < 300 || response.statusCode >= 400).toBe(true);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expect(response.body).toMatch(/dir=["']rtl["']/i);
      expect(findCookie(response, SESSION_COOKIE)).toBeUndefined();
      expect(world.repository.sessions).toHaveLength(1);
      expect(world.repository.challenges).toEqual(before.challenges);
    }

    const oldSession = await getWithSession(world.app, "/manager/orders", login.rawSessionToken);
    expect(oldSession.statusCode).toBe(200);
  });

  it("rejects a csrf_token issued for a different session", async () => {
    const world = createTestWorld();
    const first = await loginViaHttp(world);
    expect(first.rawSessionToken).toBeTruthy();
    const second = await loginViaHttp(world);
    expect(second.rawSessionToken).toBeTruthy();
    expect(world.repository.sessions).toHaveLength(2);

    const response = await postForm(
      world.app,
      "/manager/logout",
      { csrf_token: second.csrfToken },
      { cookie: sessionCookie(first.rawSessionToken) },
    );

    expect(response.statusCode).not.toBe(404);
    expect(response.statusCode).toBeLessThan(500);
    expect(response.statusCode < 300 || response.statusCode >= 400).toBe(true);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(world.repository.sessions).toHaveLength(2);
    expect(findCookie(response, SESSION_COOKIE)).toBeUndefined();
  });

  it("deletes the session, clears the cookie, redirects to login with a Persian flash, and invalidates the old cookie", async () => {
    const { world, login, cookie } = await loggedInWorld();

    const response = await postForm(
      world.app,
      "/manager/logout",
      { csrf_token: login.csrfToken },
      { cookie },
    );

    expect(response.statusCode).toBe(303);
    const location = header(response, "location");
    expect(location).toBeTruthy();
    const target = new URL(location!, "http://localhost");
    expect(target.pathname).toBe("/manager/login");

    const cleared = findCookie(response, SESSION_COOKIE);
    expect(cleared).toBeTruthy();
    expect(cookieValue(cleared)).toBe("");
    expect(cleared).toMatch(/Max-Age=0\b/i);
    expect(cleared).toMatch(/Path=\//i);

    expect(world.repository.sessions).toHaveLength(0);

    const oldCookieResponse = await getWithSession(
      world.app,
      "/manager/orders",
      login.rawSessionToken,
    );
    authRefusal(oldCookieResponse);
    expect(oldCookieResponse.body).not.toContain("csrf_token");

    const flashCookies = setCookieLines(response)
      .map((line) => line.split(";")[0].trim())
      .filter(Boolean);
    const flashResponse = await world.app.inject({
      method: "GET",
      url: `${target.pathname}${target.search}`,
      remoteAddress: DEFAULT_IP,
      headers: flashCookies.length ? { cookie: flashCookies.join("; ") } : {},
    });
    const cleanLogin = await getLoginPage(world.app);

    expect(flashResponse.statusCode).toBe(200);
    expect(header(flashResponse, "content-type")).toMatch(/text\/html/i);
    expect(flashResponse.body).toMatch(/[\u0600-\u06FF]/);
    expect(flashResponse.body).not.toBe(cleanLogin.body);
    expect(flashResponse.body.length).toBeGreaterThan(cleanLogin.body.length);
  });
});
