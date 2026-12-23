import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  MAINTENANCE_KIND,
  createSchedulerHarness,
  jobById,
} from "./spec-07-ticket-04-harness";

const ONE_MINUTE_MS = 60_000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

describe("spec-07-ticket-04 scheduler boot recovery", () => {
  it("acquires the single-instance lock, reclaims stale running leases, resumes pending work, and ensures daily maintenance scheduling", async () => {
    const harness = await createSchedulerHarness({
      initialNow: FIXED_NOW,
      jobs: [
        {
          id: "stale-running",
          kind: "test.recover",
          dedupeKey: "test:stale",
          runAt: new Date(FIXED_NOW.getTime() - ONE_MINUTE_MS),
          status: "running",
          attempts: 1,
          maxAttempts: 5,
          lockedUntil: new Date(FIXED_NOW.getTime() - 1),
          payload: { marker: "stale" },
        },
        {
          id: "boundary-running",
          kind: "test.recover",
          dedupeKey: "test:boundary",
          runAt: new Date(FIXED_NOW.getTime() - ONE_MINUTE_MS),
          status: "running",
          attempts: 1,
          maxAttempts: 5,
          lockedUntil: new Date(FIXED_NOW.getTime()),
        },
        {
          id: "fresh-running",
          kind: "test.recover",
          dedupeKey: "test:fresh",
          runAt: new Date(FIXED_NOW.getTime() - ONE_MINUTE_MS),
          status: "running",
          attempts: 1,
          maxAttempts: 5,
          lockedUntil: new Date(FIXED_NOW.getTime() + ONE_MINUTE_MS),
        },
        {
          id: "pending-due",
          kind: "test.resume",
          dedupeKey: "test:pending-due",
          runAt: new Date(FIXED_NOW.getTime() - 1_000),
          status: "pending",
          attempts: 0,
          maxAttempts: 5,
          lockedUntil: null,
        },
        {
          id: "pending-future",
          kind: "test.resume",
          dedupeKey: "test:pending-future",
          runAt: new Date(FIXED_NOW.getTime() + ONE_MINUTE_MS),
          status: "pending",
          attempts: 0,
          maxAttempts: 5,
          lockedUntil: null,
        },
      ],
    });
    const worker = harness.createWorker({ ownerId: "boot-worker" });

    expect(await worker.start()).toBe(true);
    expect(harness.db.advisoryLocks.size).toBe(1);
    expect([...harness.db.advisoryLocks.values()]).toEqual(["boot-worker"]);

    expect(jobById(harness.db, "stale-running")).toMatchObject({
      status: "pending",
      lockedUntil: null,
      attempts: 1,
    });
    expect(jobById(harness.db, "boundary-running")).toMatchObject({
      status: "pending",
      lockedUntil: null,
      attempts: 1,
    });
    expect(jobById(harness.db, "fresh-running")).toMatchObject({
      status: "running",
      attempts: 1,
    });
    expect(jobById(harness.db, "pending-due").status).toBe("pending");

    const maintenanceJob = harness.db.repository.jobs.find(
      (job) => job.dedupeKey === "maintenance:2026-06-20",
    );
    expect(maintenanceJob).toMatchObject({
      kind: MAINTENANCE_KIND,
      dedupeKey: "maintenance:2026-06-20",
      maxAttempts: 3,
      status: "pending",
    });

    await worker.runDue();

    const testCallIds = harness.calls
      .filter((call) => call.kind.startsWith("test."))
      .map((call) => call.jobId)
      .sort();
    expect(testCallIds).toEqual([
      "boundary-running",
      "pending-due",
      "stale-running",
    ]);
    expect(jobById(harness.db, "stale-running")).toMatchObject({
      status: "done",
      attempts: 2,
    });
    expect(jobById(harness.db, "boundary-running")).toMatchObject({
      status: "done",
      attempts: 2,
    });
    expect(jobById(harness.db, "pending-due")).toMatchObject({
      status: "done",
      attempts: 1,
    });
    expect(jobById(harness.db, "fresh-running")).toMatchObject({
      status: "running",
      attempts: 1,
    });
    expect(jobById(harness.db, "pending-future")).toMatchObject({
      status: "pending",
      attempts: 0,
    });

    await worker.shutdown({ timeoutMs: 100 });
    expect(harness.db.advisoryLocks.size).toBe(0);
  });

  it("preserves durable sessions, challenges, and jobs across cleanup and restart", async () => {
    const validSession = {
      id: "session-durable",
      tokenHash: "hash-session",
      csrfToken: "csrf",
      createdAt: FIXED_NOW,
      expiresAt: new Date(FIXED_NOW.getTime() + ONE_DAY_MS),
    };
    const validChallenge = {
      id: "challenge-durable",
      tokenHash: "hash-challenge",
      createdAt: FIXED_NOW,
      expiresAt: new Date(FIXED_NOW.getTime() + 600_000),
      usedAt: null,
    };
    const futureJob = {
      id: "durable-future-job",
      kind: "test.resume",
      dedupeKey: "test:durable-future",
      runAt: new Date(FIXED_NOW.getTime() + ONE_DAY_MS),
      status: "pending",
      attempts: 0,
      maxAttempts: 5,
      lockedUntil: null,
    };
    const harness = await createSchedulerHarness({
      initialNow: FIXED_NOW,
      sessions: [validSession],
      challenges: [validChallenge],
      jobs: [futureJob],
    });
    const first = harness.createWorker({ ownerId: "restart-1" });

    expect(await first.start()).toBe(true);
    await first.runDue();
    expect(harness.db.repository.sessions).toEqual([validSession]);
    expect(harness.db.repository.challenges).toEqual([validChallenge]);
    expect(jobById(harness.db, "durable-future-job").status).toBe("pending");

    await first.shutdown({ timeoutMs: 100 });
    expect(harness.db.advisoryLocks.size).toBe(0);

    const second = harness.createWorker({ ownerId: "restart-2" });
    expect(await second.start()).toBe(true);
    expect(harness.db.advisoryLocks.size).toBe(1);
    expect(harness.db.repository.sessions).toEqual([validSession]);
    expect(harness.db.repository.challenges).toEqual([validChallenge]);
    expect(jobById(harness.db, "durable-future-job").status).toBe("pending");
    expect(
      harness.db.repository.jobs.filter(
        (job) => job.dedupeKey === "maintenance:2026-06-20",
      ),
    ).toHaveLength(1);

    await second.shutdown({ timeoutMs: 100 });
    expect(harness.db.advisoryLocks.size).toBe(0);
  });
});
