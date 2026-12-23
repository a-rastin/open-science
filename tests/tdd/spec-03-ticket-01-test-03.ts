import { describe, expect, it } from "vitest";
import {
  DEFAULT_IP,
  createTestWorld,
  postLoginRequest,
} from "./spec-03-ticket-01-harness";

describe("spec-03-ticket-01 login delivery failure and rate limiting", () => {
  it("renders a Persian error and sets no cookie or session when Telegram delivery of the login link fails", async () => {
    const world = createTestWorld();
    world.gateway.sendError = new Error("Telegram API unavailable");

    const response = await postLoginRequest(world.app, DEFAULT_IP);

    expect(response.headers["content-type"]).toMatch(/text\/html/i);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(world.repository.sessions).toHaveLength(0);
    expect(world.gateway.attempts).toHaveLength(1);
    expect(world.gateway.attempts[0].chatId).toBe(world.config.telegramManagerChatId);
    expect(world.gateway.messages).toHaveLength(0);
  });

  it("rejects the sixth login request from the same IP within ten minutes with a Persian message, no challenge, and no Telegram message", async () => {
    const world = createTestWorld();
    const ip = "198.51.100.7";

    for (let index = 0; index < 5; index += 1) {
      const response = await postLoginRequest(world.app, ip);
      expect(response.statusCode).toBeLessThan(400);
    }
    expect(world.repository.challenges).toHaveLength(5);
    expect(world.gateway.messages).toHaveLength(5);

    const sixth = await postLoginRequest(world.app, ip);

    expect(sixth.statusCode).toBe(429);
    expect(sixth.body).toMatch(/[\u0600-\u06FF]/);
    expect(world.repository.challenges).toHaveLength(5);
    expect(world.gateway.attempts).toHaveLength(5);
    expect(world.gateway.messages).toHaveLength(5);
  });

  it("rate-limits independently per client IP", async () => {
    const world = createTestWorld();
    const limitedIp = "198.51.100.8";
    const otherIp = "198.51.100.9";

    for (let index = 0; index < 5; index += 1) {
      await postLoginRequest(world.app, limitedIp);
    }
    expect((await postLoginRequest(world.app, limitedIp)).statusCode).toBe(429);

    const otherResponse = await postLoginRequest(world.app, otherIp);

    expect(otherResponse.statusCode).toBeLessThan(400);
    expect(world.repository.challenges).toHaveLength(6);
    expect(world.gateway.messages).toHaveLength(6);
  });

  it("allows requests from the same IP again after the ten-minute window passes", async () => {
    const world = createTestWorld();
    const ip = "198.51.100.10";

    for (let index = 0; index < 5; index += 1) {
      await postLoginRequest(world.app, ip);
    }
    expect((await postLoginRequest(world.app, ip)).statusCode).toBe(429);

    world.clock.advanceMs(10 * 60 * 1000 + 1000);
    const afterWindow = await postLoginRequest(world.app, ip);

    expect(afterWindow.statusCode).toBeLessThan(400);
    expect(world.repository.challenges).toHaveLength(6);
    expect(world.gateway.messages).toHaveLength(6);
  });
});
