import { describe, expect, it } from "vitest";
import {
  DEFAULT_IP,
  FIXED_NOW,
  createTestWorld,
  getLoginPage,
  postLoginRequest,
  sha256Hex,
} from "./spec-03-ticket-01-harness";

describe("spec-03-ticket-01 manager login HTTP edge", () => {
  it("renders a Persian RTL login page with the ارسال لینک ورود form posting to /manager/login/request without a session", async () => {
    const world = createTestWorld();

    const response = await getLoginPage(world.app);

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/text\/html/i);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(response.body).toMatch(/dir=["']rtl["']/i);
    expect(response.body).toMatch(/lang=["']fa["']/i);
    expect(response.body).toContain("ارسال لینک ورود");
    expect(response.body).toMatch(/action=["']\/manager\/login\/request["']/i);
    expect(response.body).toMatch(/method=["']post["']/i);
    expect(response.body).not.toMatch(/type=["']password["']/i);
    expect(response.body).not.toContain("telegram-widget");
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("creates a hashed ten-minute challenge, builds the URL-encoded verification link, and sends it only to the Manager chat", async () => {
    const rawToken = "raw+token/with=chars";
    const managerChatId = "777000111";
    const baseUrl = "https://panel.example.test";
    const world = createTestWorld({
      env: {
        DASHBOARD_BASE_URL: baseUrl,
        TELEGRAM_MANAGER_CHAT_ID: managerChatId,
      },
      tokens: [rawToken],
    });

    const response = await postLoginRequest(world.app, DEFAULT_IP);

    expect(response.statusCode).toBeLessThan(400);
    expect(world.repository.challenges).toHaveLength(1);
    const challenge = world.repository.challenges[0];
    expect(challenge).toMatchObject({
      tokenHash: sha256Hex(rawToken),
      createdAt: FIXED_NOW,
      expiresAt: new Date(FIXED_NOW.getTime() + 600_000),
      usedAt: null,
    });
    expect(JSON.stringify(challenge)).not.toContain(rawToken);
    expect(world.repository.sessions).toHaveLength(0);

    const expectedLink = `${baseUrl}/manager/login/verify?token=${encodeURIComponent(rawToken)}`;
    expect(expectedLink).toContain("token=raw%2Btoken%2Fwith%3Dchars");
    expect(world.gateway.attempts).toHaveLength(1);
    expect(world.gateway.messages).toHaveLength(1);
    expect(world.gateway.messages[0].chatId).toBe(managerChatId);
    expect(world.gateway.messages[0].text).toContain(expectedLink);
    expect(world.gateway.messages[0].disableWebPagePreview).toBe(true);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("disables Telegram link previews so the preview fetch cannot consume the one-time login token before the Manager clicks", async () => {
    const world = createTestWorld({ tokens: ["raw-login-token"] });

    await postLoginRequest(world.app, DEFAULT_IP);

    expect(world.gateway.messages).toHaveLength(1);
    expect(world.gateway.messages[0].disableWebPagePreview).toBe(true);
  });

  it("uses the configured LOGIN_CHALLENGE_TTL_SECONDS for challenges created through the HTTP request", async () => {
    const world = createTestWorld({
      env: { LOGIN_CHALLENGE_TTL_SECONDS: "1200" },
    });

    const response = await postLoginRequest(world.app);

    expect(response.statusCode).toBeLessThan(400);
    expect(world.repository.challenges).toHaveLength(1);
    expect(world.repository.challenges[0].expiresAt).toEqual(
      new Date(FIXED_NOW.getTime() + 1_200_000),
    );
  });
});
