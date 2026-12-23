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

describe("spec-07-ticket-03 maintenance retry and maximum attempts", () => {
  it("retries a failed cleanup up to three attempts and still schedules the next day", async () => {
    const world = await createMaintenanceWorld({ initialNow: FIXED_NOW });
    await ensureScheduled(world.maintenance);
    const todaysJob = maintenanceJobs(world.scheduler)[0];
    world.repository.failuresRemaining = 100;

    expect(await runDueMaintenanceJobs(world)).toBe(1);
    expect(todaysJob.attempts).toBe(1);
    expect(todaysJob.status).toBe("pending");
    expect(todaysJob.lastError).toContain("simulated maintenance repository failure");
    expect(
      maintenanceJobs(world.scheduler).some(
        (job) => job.dedupeKey === "maintenance:2026-06-21",
      ),
    ).toBe(true);

    for (const expectedAttempts of [2, 3]) {
      const retryAt = new Date(Math.max(world.clock.now().getTime(), new Date(todaysJob.runAt).getTime()));
      world.clock.set(retryAt);
      expect(await runDueMaintenanceJobs(world)).toBe(1);
      expect(todaysJob.attempts).toBe(expectedAttempts);
      if (expectedAttempts < 3) {
        expect(todaysJob.status).toBe("pending");
      }
    }

    expect(todaysJob.status).toBe("failed");
    expect(todaysJob.attempts).toBe(3);
    expect(todaysJob.lastError).toContain("simulated maintenance repository failure");

    const nextDayJobs = maintenanceJobs(world.scheduler).filter(
      (job) => job.dedupeKey === "maintenance:2026-06-21",
    );
    expect(nextDayJobs).toHaveLength(1);
    expect(nextDayJobs[0]).toMatchObject({ maxAttempts: 3, status: "pending" });

    world.clock.set(new Date("2026-06-21T00:00:00.000Z"));
    await ensureScheduled(world.restart());
    expect(maintenanceJobs(world.scheduler)).toHaveLength(2);
    expect(
      maintenanceJobs(world.scheduler).filter(
        (job) => job.dedupeKey === "maintenance:2026-06-20",
      ),
    ).toHaveLength(1);
  });

  it("keeps the day's job eligible for retry after a transient failure and completes idempotently", async () => {
    const world = await createMaintenanceWorld({
      initialNow: FIXED_NOW,
      challenges: [
        { id: "expired-challenge", expiresAt: new Date(FIXED_NOW.getTime() - 1) },
      ],
      sessions: [
        { id: "expired-session", expiresAt: new Date(FIXED_NOW.getTime() - 1) },
      ],
      jobs: [
        {
          id: "done-older",
          status: "done",
          completedAt: new Date(FIXED_NOW.getTime() - 31 * 24 * 60 * 60 * 1000),
          updatedAt: new Date(FIXED_NOW.getTime() - 31 * 24 * 60 * 60 * 1000),
        },
      ],
    });
    await ensureScheduled(world.maintenance);
    const todaysJob = maintenanceJobs(world.scheduler)[0];
    world.repository.failuresRemaining = 1;

    expect(await runDueMaintenanceJobs(world)).toBe(1);
    expect(todaysJob.attempts).toBe(1);
    expect(todaysJob.status).toBe("pending");
    expect(world.repository.challenges).toHaveLength(1);
    expect(world.repository.sessions).toHaveLength(1);
    expect(world.repository.jobs).toHaveLength(1);

    const retryAt = new Date(Math.max(world.clock.now().getTime(), new Date(todaysJob.runAt).getTime()));
    world.clock.set(retryAt);
    expect(await runDueMaintenanceJobs(world)).toBe(1);

    expect(todaysJob.attempts).toBe(2);
    expect(todaysJob.status).toBe("done");
    expect(world.repository.challenges).toEqual([]);
    expect(world.repository.sessions).toEqual([]);
    expect(world.repository.jobs).toEqual([]);
    expect(
      maintenanceJobs(world.scheduler).filter(
        (job) => job.dedupeKey === "maintenance:2026-06-21",
      ),
    ).toHaveLength(1);
  });
});
