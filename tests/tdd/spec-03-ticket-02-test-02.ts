import { describe, expect, it } from "vitest";
import {
  createTestWorld,
  sha256Hex,
  verifyChallengeForTest,
} from "./spec-03-ticket-02-harness";

export const CHALLENGE_TOKEN = Buffer.alloc(32, 0x22).toString("base64url");

describe("spec-03-ticket-02 ManagerAuthentication session lookup and logout", () => {
  it("authenticates a session by hashing the raw token and returns its CSRF token", async () => {
    const world = createTestWorld();
    const created = await verifyChallengeForTest(world);

    const session = await world.managerAuth.authenticate(created.rawSessionToken);

    expect(session).not.toBeNull();
    expect(session?.csrfToken).toBe(created.csrfToken);
    expect(world.repository.sessions[0].tokenHash).toBe(
      sha256Hex(created.rawSessionToken),
    );
  });

  it("returns null for unknown and expired session tokens", async () => {
    const world = createTestWorld();
    const created = await verifyChallengeForTest(world);

    expect(await world.managerAuth.authenticate("unknown-session-token")).toBeNull();

    world.clock.advanceMs(604800 * 1000 + 1);
    expect(await world.managerAuth.authenticate(created.rawSessionToken)).toBeNull();
  });

  it("creates distinct session tokens and CSRF tokens for separate sessions", async () => {
    const world = createTestWorld();
    const first = await verifyChallengeForTest(world);
    const second = await verifyChallengeForTest(world);

    expect(first.rawSessionToken).not.toBe(second.rawSessionToken);
    expect(first.csrfToken).not.toBe(second.csrfToken);
    expect(world.repository.sessions).toHaveLength(2);
    expect(world.repository.sessions[0].id).not.toBe(world.repository.sessions[1].id);
    expect(world.repository.sessions[0].tokenHash).not.toBe(
      world.repository.sessions[1].tokenHash,
    );
  });

  it("logs out one session by deleting only its row and rejecting later authentication", async () => {
    const world = createTestWorld();
    const first = await verifyChallengeForTest(world);
    const second = await verifyChallengeForTest(world);

    await world.managerAuth.logout(first.rawSessionToken);

    expect(world.repository.sessions).toHaveLength(1);
    expect(world.repository.sessions[0].tokenHash).toBe(
      sha256Hex(second.rawSessionToken),
    );
    expect(await world.managerAuth.authenticate(first.rawSessionToken)).toBeNull();
    expect(await world.managerAuth.authenticate(second.rawSessionToken)).not.toBeNull();
  });
});
