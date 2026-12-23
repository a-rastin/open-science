import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  MAINTENANCE_KIND,
  createMaintenanceWorld,
  handleMaintenanceJob,
  jobIds,
} from "./spec-07-ticket-03-harness";

describe("spec-07-ticket-03 maintenance cleanup expired authentication artifacts", () => {
  it("deletes expired Manager login challenges and sessions using the injected Clock", async () => {
    const world = await createMaintenanceWorld({
      initialNow: FIXED_NOW,
      challenges: [
        {
          id: "challenge-expired-boundary",
          expiresAt: FIXED_NOW,
          createdAt: new Date(FIXED_NOW.getTime() - 600_000),
          usedAt: null,
        },
        {
          id: "challenge-expired-before",
          expiresAt: new Date(FIXED_NOW.getTime() - 1),
          createdAt: new Date(FIXED_NOW.getTime() - 600_000),
          usedAt: null,
        },
        {
          id: "challenge-expired-used",
          expiresAt: new Date(FIXED_NOW.getTime() - 60_000),
          createdAt: new Date(FIXED_NOW.getTime() - 660_000),
          usedAt: new Date(FIXED_NOW.getTime() - 600_000),
        },
        {
          id: "challenge-valid-boundary",
          expiresAt: new Date(FIXED_NOW.getTime() + 1),
          createdAt: FIXED_NOW,
          usedAt: null,
        },
        {
          id: "challenge-valid-later",
          expiresAt: new Date(FIXED_NOW.getTime() + 600_000),
          createdAt: FIXED_NOW,
          usedAt: new Date(FIXED_NOW.getTime() + 1),
        },
      ],
      sessions: [
        {
          id: "session-expired-boundary",
          expiresAt: FIXED_NOW,
          createdAt: new Date(FIXED_NOW.getTime() - 7 * 24 * 60 * 60 * 1000),
        },
        {
          id: "session-expired-before",
          expiresAt: new Date(FIXED_NOW.getTime() - 1),
          createdAt: new Date(FIXED_NOW.getTime() - 7 * 24 * 60 * 60 * 1000),
        },
        {
          id: "session-valid-boundary",
          expiresAt: new Date(FIXED_NOW.getTime() + 1),
          createdAt: FIXED_NOW,
        },
        {
          id: "session-valid-later",
          expiresAt: new Date(FIXED_NOW.getTime() + 86_400_000),
          createdAt: FIXED_NOW,
        },
      ],
    });

    await handleMaintenanceJob(world.maintenance, {
      id: "maintenance-job",
      kind: MAINTENANCE_KIND,
      payload: {},
    });

    expect(jobIds(world.repository.challenges)).toEqual([
      "challenge-valid-boundary",
      "challenge-valid-later",
    ]);
    expect(jobIds(world.repository.sessions)).toEqual([
      "session-valid-boundary",
      "session-valid-later",
    ]);
  });

  it("leaves all unexpired authentication artifacts untouched when the Clock advances", async () => {
    const world = await createMaintenanceWorld({
      initialNow: FIXED_NOW,
      challenges: [
        {
          id: "challenge-valid",
          expiresAt: new Date(FIXED_NOW.getTime() + 300_000),
          createdAt: FIXED_NOW,
          usedAt: null,
        },
      ],
      sessions: [
        {
          id: "session-valid",
          expiresAt: new Date(FIXED_NOW.getTime() + 86_400_000),
          createdAt: FIXED_NOW,
        },
      ],
    });

    await handleMaintenanceJob(world.maintenance, {
      id: "maintenance-job-1",
      kind: MAINTENANCE_KIND,
      payload: {},
    });
    expect(jobIds(world.repository.challenges)).toEqual(["challenge-valid"]);
    expect(jobIds(world.repository.sessions)).toEqual(["session-valid"]);

    world.clock.set(new Date(FIXED_NOW.getTime() + 300_000));
    await handleMaintenanceJob(world.maintenance, {
      id: "maintenance-job-2",
      kind: MAINTENANCE_KIND,
      payload: {},
    });

    expect(world.repository.challenges).toEqual([]);
    expect(jobIds(world.repository.sessions)).toEqual(["session-valid"]);
  });
});
