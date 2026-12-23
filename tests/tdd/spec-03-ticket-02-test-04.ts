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
} from "./spec-03-ticket-02-harness";

describe("spec-03-ticket-02 protected dashboard, session enforcement, and response security", () => {
  it("refuses /manager/orders without a session without exposing dashboard content or a cookie", async () => {
    const world = createTestWorld();

    const response = await world.app.inject({
      method: "GET",
      url: "/manager/orders",
      remoteAddress: DEFAULT_IP,
    });

    authRefusal(response);
    expect(findCookie(response, SESSION_COOKIE)).toBeUndefined();
    expect(response.body).not.toContain("csrf_token");
    expect(response.body).not.toContain("/manager/logout");
  });

  it("refuses an unknown session cookie and protects every non-login /manager/* path", async () => {
    const world = createTestWorld();

    const unknown = await getWithSession(world.app, "/manager/orders", "unknown-session-token");
    authRefusal(unknown);
    expect(unknown.body).not.toContain("csrf_token");
    expect(unknown.body).not.toContain("/manager/logout");

    const arbitrary = await world.app.inject({
      method: "GET",
      url: "/manager/not-a-real-route",
      remoteAddress: DEFAULT_IP,
    });
    authRefusal(arbitrary);
    expect(arbitrary.body).not.toContain("csrf_token");
  });

  it("refuses an expired session cookie after the configured session TTL", async () => {
    const world = createTestWorld();
    const login = await loginViaHttp(world);
    expect(login.verifyResponse.statusCode).toBeGreaterThanOrEqual(300);
    expect(login.verifyResponse.statusCode).toBeLessThan(400);
    expect(login.rawSessionToken).toBeTruthy();

    world.clock.advanceMs(604800 * 1000 + 1);
    const response = await getWithSession(world.app, "/manager/orders", login.rawSessionToken);

    authRefusal(response);
    expect(response.body).not.toContain("csrf_token");
    expect(response.body).not.toContain("/manager/logout");
  });

  it("renders the protected Persian RTL dashboard placeholder with a CSRF-protected logout form and security headers", async () => {
    const world = createTestWorld();
    const login = await loginViaHttp(world);
    expect(login.verifyResponse.statusCode).toBeGreaterThanOrEqual(300);
    expect(login.verifyResponse.statusCode).toBeLessThan(400);
    expect(login.rawSessionToken).toBeTruthy();
    expect(login.csrfToken).toBeTruthy();

    const response = await getWithSession(world.app, "/manager/orders", login.rawSessionToken);

    expect(response.statusCode).toBe(200);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toMatch(/lang=["']fa["']/i);
    expect(response.body).toMatch(/dir=["']rtl["']/i);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(response.body).toMatch(/name=["']csrf_token["']/i);
    expect(response.body).toContain(login.csrfToken);
    expect(response.body).toMatch(/action=["']\/manager\/logout["']/i);
    expect(response.body).toMatch(/method=["']post["']/i);

    expect(header(response, "referrer-policy")).toBe("no-referrer");
    expect(header(response, "x-content-type-options")).toBe("nosniff");
    expect(header(response, "x-frame-options")).toMatch(/DENY/i);
    const csp = header(response, "content-security-policy");
    expect(csp).toBeTruthy();
    expect(csp).toMatch(/default-src\s+'none'/i);
    expect(csp).toMatch(/frame-ancestors\s+'none'/i);
  });

  it("keeps the login page public as the health probe target and exposes no health or static route", async () => {
    const world = createTestWorld();

    const loginPage = await getLoginPage(world.app);
    expect(loginPage.statusCode).toBe(200);

    const health = await world.app.inject({
      method: "GET",
      url: "/health",
      remoteAddress: DEFAULT_IP,
    });
    expect(health.statusCode).toBe(404);

    const staticAsset = await world.app.inject({
      method: "GET",
      url: "/static/app.js",
      remoteAddress: DEFAULT_IP,
    });
    expect(staticAsset.statusCode).toBe(404);

    const protectedPath = await world.app.inject({
      method: "GET",
      url: "/manager/other",
      remoteAddress: DEFAULT_IP,
    });
    authRefusal(protectedPath);
  });

  it("escapes HTML from untrusted tokens and session cookies on error responses", async () => {
    const world = createTestWorld();
    const payload = "<script>alert(1)</script>";

    const verify = await world.app.inject({
      method: "GET",
      url: `/manager/login/verify?token=${encodeURIComponent(payload)}`,
      remoteAddress: DEFAULT_IP,
    });
    expect(verify.statusCode).toBeLessThan(500);
    expect(verify.statusCode < 300 || verify.statusCode >= 400).toBe(true);
    expect(verify.statusCode).not.toBe(404);
    expect(verify.body).not.toContain(payload);
    expect(verify.body).not.toMatch(/<script/i);

    const cookieProbe = await getWithSession(world.app, "/manager/orders", payload);
    authRefusal(cookieProbe);
    expect(cookieProbe.body).not.toContain(payload);
    expect(cookieProbe.body).not.toMatch(/<script/i);
  });

});
