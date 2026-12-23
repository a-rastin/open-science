import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  createTestWorld,
  createChallengeForTest,
  sha256Hex,
} from "./spec-03-ticket-02-harness";

export const CHALLENGE_TOKEN = Buffer.alloc(32, 0x11).toString("base64url");

describe("spec-03-ticket-02 ManagerAuthentication challenge verification", () => {
  it("consumes a valid unexpired challenge and creates a hashed seven-day session with a random CSRF token", async () => {
    const world = createTestWorld({ tokens: [CHALLENGE_TOKEN] });
    const created = await world.managerAuth.createChallenge();
    expect(created.rawToken).toBe(CHALLENGE_TOKEN);

    const result = await world.managerAuth.verifyChallenge(CHALLENGE_TOKEN);

    expect(result.rawSessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(result.rawSessionToken, "base64url")).toHaveLength(32);
    expect(Buffer.from(result.rawSessionToken, "base64url").toString("base64url")).toBe(
      result.rawSessionToken,
    );
    expect(typeof result.csrfToken).toBe("string");
    expect(result.csrfToken.length).toBeGreaterThanOrEqual(16);
    expect(result.csrfToken).not.toBe(result.rawSessionToken);

    expect(world.repository.challenges).toHaveLength(1);
    expect(world.repository.challenges[0].usedAt).toEqual(FIXED_NOW);

    expect(world.repository.sessions).toHaveLength(1);
    const session = world.repository.sessions[0];
    expect(session).toMatchObject({
      tokenHash: sha256Hex(result.rawSessionToken),
      csrfToken: result.csrfToken,
      createdAt: FIXED_NOW,
      expiresAt: new Date(FIXED_NOW.getTime() + 604800 * 1000),
    });
    expect(session.id).toBeTruthy();
    expect(session.tokenHash).not.toBe(result.rawSessionToken);
    expect(JSON.stringify(world.repository.sessions)).not.toContain(result.rawSessionToken);
    expect(JSON.stringify(world.repository.challenges)).not.toContain(CHALLENGE_TOKEN);
  });

  it("uses the configured SESSION_TTL_SECONDS for the new session expiry", async () => {
    const world = createTestWorld({
      env: { SESSION_TTL_SECONDS: "3600" },
      tokens: [CHALLENGE_TOKEN],
    });
    await createChallengeForTest(world);

    const result = await world.managerAuth.verifyChallenge(CHALLENGE_TOKEN);

    expect(world.repository.sessions).toHaveLength(1);
    expect(world.repository.sessions[0].expiresAt).toEqual(
      new Date(FIXED_NOW.getTime() + 3600 * 1000),
    );
    expect(result.rawSessionToken).toBeTruthy();
  });

  it("rejects an unknown token with AUTH_INVALID and creates no session", async () => {
    const world = createTestWorld();

    await expect(
      world.managerAuth.verifyChallenge("not-a-real-challenge-token"),
    ).rejects.toMatchObject({ code: "AUTH_INVALID" });

    expect(world.repository.sessions).toHaveLength(0);
    expect(world.repository.challenges).toHaveLength(0);
  });

  it("rejects an expired challenge with AUTH_INVALID, leaves it unused, and creates no session", async () => {
    const world = createTestWorld({ tokens: [CHALLENGE_TOKEN] });
    await createChallengeForTest(world);
    world.clock.advanceMs(600_000 + 1);

    await expect(
      world.managerAuth.verifyChallenge(CHALLENGE_TOKEN),
    ).rejects.toMatchObject({ code: "AUTH_INVALID" });

    expect(world.repository.sessions).toHaveLength(0);
    expect(world.repository.challenges[0].usedAt).toBeNull();
  });

  it("rejects a replayed token with AUTH_INVALID after the challenge was already used", async () => {
    const world = createTestWorld({ tokens: [CHALLENGE_TOKEN] });
    await createChallengeForTest(world);
    const first = await world.managerAuth.verifyChallenge(CHALLENGE_TOKEN);
    expect(first.rawSessionToken).toBeTruthy();
    world.clock.advanceMs(1000);

    await expect(
      world.managerAuth.verifyChallenge(CHALLENGE_TOKEN),
    ).rejects.toMatchObject({ code: "AUTH_INVALID" });

    expect(world.repository.sessions).toHaveLength(1);
    expect(world.repository.challenges[0].usedAt).toEqual(FIXED_NOW);
  });

  it("consumes a challenge only once when two verifications race", async () => {
    const world = createTestWorld({ tokens: [CHALLENGE_TOKEN] });
    await createChallengeForTest(world);

    const results = await Promise.allSettled([
      world.managerAuth.verifyChallenge(CHALLENGE_TOKEN),
      world.managerAuth.verifyChallenge(CHALLENGE_TOKEN),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "AUTH_INVALID",
    });
    expect(world.repository.sessions).toHaveLength(1);
    expect(world.repository.challenges).toHaveLength(1);
    expect(world.repository.challenges[0].usedAt).toEqual(FIXED_NOW);
  });
});
