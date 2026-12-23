import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  createTestWorld,
  sha256Hex,
} from "./spec-03-ticket-01-harness";

describe("spec-03-ticket-01 ManagerAuthentication challenge creation", () => {
  it("returns a raw 32-byte base64url token and persists only its SHA-256 hash with a ten-minute expiry", async () => {
    const rawToken = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString("base64url");
    expect(Buffer.from(rawToken, "base64url")).toHaveLength(32);
    const world = createTestWorld({ tokens: [rawToken] });

    const result = await world.managerAuth.createChallenge();

    expect(result.rawToken).toBe(rawToken);
    expect(result.expiresAt).toEqual(new Date(FIXED_NOW.getTime() + 600_000));
    expect(world.oneTimeCodeSource.calls).toBe(1);
    expect(world.repository.challenges).toHaveLength(1);

    const challenge = world.repository.challenges[0];
    expect(challenge).toMatchObject({
      id: "00000000-0000-4000-8000-000000000001",
      tokenHash: sha256Hex(rawToken),
      createdAt: FIXED_NOW,
      expiresAt: new Date(FIXED_NOW.getTime() + 600_000),
      usedAt: null,
    });
    expect(challenge.tokenHash).not.toBe(rawToken);
    expect(JSON.stringify(challenge)).not.toContain(rawToken);
    expect(Object.values(challenge)).not.toContain(rawToken);
  });

  it("uses the injected login challenge TTL in seconds", async () => {
    const world = createTestWorld({
      env: { LOGIN_CHALLENGE_TTL_SECONDS: "900" },
    });

    const result = await world.managerAuth.createChallenge();

    const expectedExpiry = new Date(FIXED_NOW.getTime() + 900_000);
    expect(result.expiresAt).toEqual(expectedExpiry);
    expect(world.repository.challenges[0].expiresAt).toEqual(expectedExpiry);
  });

  it("creates one distinct hashed challenge per call without storing any raw token", async () => {
    const firstToken = "first-raw-challenge-token";
    const secondToken = "second-raw-challenge-token";
    const world = createTestWorld({ tokens: [firstToken, secondToken] });

    const first = await world.managerAuth.createChallenge();
    world.clock.advanceMs(30_000);
    const second = await world.managerAuth.createChallenge();

    expect(first.rawToken).toBe(firstToken);
    expect(second.rawToken).toBe(secondToken);
    expect(world.repository.challenges).toHaveLength(2);
    expect(world.repository.challenges.map((row) => row.tokenHash)).toEqual([
      sha256Hex(firstToken),
      sha256Hex(secondToken),
    ]);
    expect(world.repository.challenges[0].id).not.toBe(world.repository.challenges[1].id);
    expect(world.repository.challenges[0].expiresAt).toEqual(
      new Date(FIXED_NOW.getTime() + 600_000),
    );
    expect(world.repository.challenges[1].expiresAt).toEqual(
      new Date(FIXED_NOW.getTime() + 30_000 + 600_000),
    );
    const stored = JSON.stringify(world.repository.challenges);
    expect(stored).not.toContain(firstToken);
    expect(stored).not.toContain(secondToken);
  });
});
