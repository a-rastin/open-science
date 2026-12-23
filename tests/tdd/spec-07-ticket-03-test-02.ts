import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  MAINTENANCE_KIND,
  ONE_DAY_MS,
  createMaintenanceWorld,
  handleMaintenanceJob,
  jobIds,
} from "./spec-07-ticket-03-harness";

const CUTOFF = new Date(FIXED_NOW.getTime() - 30 * ONE_DAY_MS);
const OLDER_THAN_RETENTION = new Date(CUTOFF.getTime() - 1);
const EXACT_RETENTION_BOUNDARY = new Date(CUTOFF.getTime());
const RECENT = new Date(FIXED_NOW.getTime() - ONE_DAY_MS);
const VERY_OLD = new Date(FIXED_NOW.getTime() - 100 * ONE_DAY_MS);

describe("spec-07-ticket-03 finished job retention", () => {
  it("deletes done and failed jobs older than 30 days and keeps recent and boundary jobs", async () => {
    const world = await createMaintenanceWorld({
      initialNow: FIXED_NOW,
      jobs: [
        {
          id: "done-older",
          status: "done",
          completedAt: OLDER_THAN_RETENTION,
          updatedAt: OLDER_THAN_RETENTION,
        },
        {
          id: "failed-older",
          status: "failed",
          completedAt: OLDER_THAN_RETENTION,
          updatedAt: OLDER_THAN_RETENTION,
        },
        {
          id: "done-boundary",
          status: "done",
          completedAt: EXACT_RETENTION_BOUNDARY,
          updatedAt: EXACT_RETENTION_BOUNDARY,
        },
        {
          id: "failed-boundary",
          status: "failed",
          completedAt: EXACT_RETENTION_BOUNDARY,
          updatedAt: EXACT_RETENTION_BOUNDARY,
        },
        {
          id: "done-recent",
          status: "done",
          completedAt: RECENT,
          updatedAt: RECENT,
        },
        {
          id: "failed-recent",
          status: "failed",
          completedAt: RECENT,
          updatedAt: RECENT,
        },
      ],
    });

    await handleMaintenanceJob(world.maintenance, {
      id: "maintenance-job",
      kind: MAINTENANCE_KIND,
      payload: {},
    });

    expect(jobIds(world.repository.jobs)).toEqual([
      "done-boundary",
      "done-recent",
      "failed-boundary",
      "failed-recent",
    ]);
  });

  it("preserves pending and running jobs regardless of age", async () => {
    const world = await createMaintenanceWorld({
      initialNow: FIXED_NOW,
      jobs: [
        {
          id: "pending-very-old",
          status: "pending",
          createdAt: VERY_OLD,
          updatedAt: VERY_OLD,
          completedAt: null,
        },
        {
          id: "running-very-old",
          status: "running",
          createdAt: VERY_OLD,
          updatedAt: VERY_OLD,
          completedAt: null,
        },
        {
          id: "pending-recent",
          status: "pending",
          createdAt: RECENT,
          updatedAt: RECENT,
          completedAt: null,
        },
        {
          id: "running-recent",
          status: "running",
          createdAt: RECENT,
          updatedAt: RECENT,
          completedAt: null,
        },
        {
          id: "done-older",
          status: "done",
          completedAt: OLDER_THAN_RETENTION,
          updatedAt: OLDER_THAN_RETENTION,
        },
      ],
    });

    await handleMaintenanceJob(world.maintenance, {
      id: "maintenance-job",
      kind: MAINTENANCE_KIND,
      payload: {},
    });

    expect(jobIds(world.repository.jobs)).toEqual([
      "pending-recent",
      "pending-very-old",
      "running-recent",
      "running-very-old",
    ]);
  });

  it("is idempotent across repeated executions", async () => {
    const world = await createMaintenanceWorld({
      initialNow: FIXED_NOW,
      challenges: [
        { id: "expired-challenge", expiresAt: OLDER_THAN_RETENTION },
        {
          id: "valid-challenge",
          expiresAt: new Date(FIXED_NOW.getTime() + ONE_DAY_MS),
        },
      ],
      sessions: [
        { id: "expired-session", expiresAt: OLDER_THAN_RETENTION },
        {
          id: "valid-session",
          expiresAt: new Date(FIXED_NOW.getTime() + ONE_DAY_MS),
        },
      ],
      jobs: [
        {
          id: "done-older",
          status: "done",
          completedAt: OLDER_THAN_RETENTION,
          updatedAt: OLDER_THAN_RETENTION,
        },
        {
          id: "pending-old",
          status: "pending",
          createdAt: VERY_OLD,
          updatedAt: VERY_OLD,
          completedAt: null,
        },
      ],
    });

    const firstJob = {
      id: "maintenance-job-1",
      kind: MAINTENANCE_KIND,
      payload: {},
    };
    await handleMaintenanceJob(world.maintenance, firstJob);
    const afterFirst = {
      challenges: jobIds(world.repository.challenges),
      sessions: jobIds(world.repository.sessions),
      jobs: jobIds(world.repository.jobs),
    };
    expect(afterFirst).toEqual({
      challenges: ["valid-challenge"],
      sessions: ["valid-session"],
      jobs: ["pending-old"],
    });

    await handleMaintenanceJob(world.maintenance, firstJob);
    await handleMaintenanceJob(world.maintenance, {
      id: "maintenance-job-duplicate",
      kind: MAINTENANCE_KIND,
      payload: {},
    });

    expect({
      challenges: jobIds(world.repository.challenges),
      sessions: jobIds(world.repository.sessions),
      jobs: jobIds(world.repository.jobs),
    }).toEqual(afterFirst);
  });
});
