import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  MAINTENANCE_KIND,
  createMaintenanceWorld,
  ensureScheduled,
  runDueMaintenanceJobs,
} from "./spec-07-ticket-03-harness";

function maintenanceJobs(scheduler: { jobs: any[] }) {
  return scheduler.jobs.filter((job) => job.kind === MAINTENANCE_KIND);
}

describe("spec-07-ticket-03 daily maintenance.cleanup scheduling", () => {
  it("schedules one maintenance.cleanup job per UTC day with the dedupe key, three attempts, and a due runAt", async () => {
    const world = await createMaintenanceWorld({ initialNow: FIXED_NOW });

    await ensureScheduled(world.maintenance);

    const jobs = maintenanceJobs(world.scheduler);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: MAINTENANCE_KIND,
      dedupeKey: "maintenance:2026-06-20",
      maxAttempts: 3,
      status: "pending",
    });
    expect(new Date(jobs[0].runAt).getTime()).toBeLessThanOrEqual(
      FIXED_NOW.getTime(),
    );
  });

  it("deduplicates repeat startup and restart on the same UTC day", async () => {
    const world = await createMaintenanceWorld({ initialNow: FIXED_NOW });

    await ensureScheduled(world.maintenance);
    await ensureScheduled(world.maintenance);

    const restarted = world.restart();
    await ensureScheduled(restarted);
    await ensureScheduled(restarted);

    const jobs = maintenanceJobs(world.scheduler);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].dedupeKey).toBe("maintenance:2026-06-20");
  });

  it("rolls to a new dedupe key only after the UTC day boundary", async () => {
    const world = await createMaintenanceWorld({ initialNow: FIXED_NOW });
    await ensureScheduled(world.maintenance);

    world.clock.set(new Date("2026-06-20T23:59:59.999Z"));
    await ensureScheduled(world.maintenance);
    expect(maintenanceJobs(world.scheduler)).toHaveLength(1);

    world.clock.set(new Date("2026-06-21T00:00:00.000Z"));
    const restarted = world.restart();
    await ensureScheduled(restarted);

    const jobs = maintenanceJobs(world.scheduler);
    expect(jobs).toHaveLength(2);
    expect(jobs.map((job) => job.dedupeKey).sort()).toEqual([
      "maintenance:2026-06-20",
      "maintenance:2026-06-21",
    ]);
    const nextDay = jobs.find((job) => job.dedupeKey === "maintenance:2026-06-21");
    expect(nextDay).toMatchObject({ maxAttempts: 3 });
    expect(new Date(nextDay.runAt).getTime()).toBeLessThanOrEqual(
      new Date("2026-06-21T00:00:00.000Z").getTime(),
    );
  });

  it("reschedules the next day idempotently after completion and chains across day rollovers", async () => {
    const world = await createMaintenanceWorld({ initialNow: FIXED_NOW });
    await ensureScheduled(world.maintenance);

    expect(await runDueMaintenanceJobs(world)).toBe(1);
    expect(maintenanceJobs(world.scheduler)[0].status).toBe("done");

    let jobs = maintenanceJobs(world.scheduler);
    expect(jobs).toHaveLength(2);
    const nextDay = jobs.find((job) => job.dedupeKey === "maintenance:2026-06-21");
    expect(nextDay).toBeDefined();
    expect(nextDay).toMatchObject({ maxAttempts: 3, status: "pending" });
    expect(new Date(nextDay.runAt).getTime()).toBeGreaterThanOrEqual(
      new Date("2026-06-21T00:00:00.000Z").getTime(),
    );
    expect(new Date(nextDay.runAt).getTime()).toBeLessThan(
      new Date("2026-06-22T00:00:00.000Z").getTime(),
    );

    await ensureScheduled(world.maintenance);
    await ensureScheduled(world.restart());
    expect(maintenanceJobs(world.scheduler)).toHaveLength(2);

    world.clock.set(new Date("2026-06-21T00:00:00.000Z"));
    expect(await runDueMaintenanceJobs(world, world.maintenance)).toBe(1);

    jobs = maintenanceJobs(world.scheduler);
    expect(jobs).toHaveLength(3);
    expect(jobs.map((job) => job.dedupeKey).sort()).toEqual([
      "maintenance:2026-06-20",
      "maintenance:2026-06-21",
      "maintenance:2026-06-22",
    ]);
    expect(jobs.every((job) => job.maxAttempts === 3)).toBe(true);
  });
});
