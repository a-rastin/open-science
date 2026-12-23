import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  createSchedulerHarness,
  jobById,
} from "./spec-07-ticket-04-harness";

describe("spec-07-ticket-04 single-instance scheduler advisory lock", () => {
  it("prevents a second worker from acquiring the lock or claiming jobs while the first holds it", async () => {
    const harness = await createSchedulerHarness({
      initialNow: FIXED_NOW,
      jobs: [
        {
          id: "pending-due",
          kind: "test.resume",
          dedupeKey: "test:pending-due",
          runAt: FIXED_NOW,
          status: "pending",
          attempts: 0,
          maxAttempts: 5,
          lockedUntil: null,
        },
      ],
    });
    const primary = harness.createWorker({ ownerId: "primary" });
    const secondary = harness.createWorker({ ownerId: "secondary" });

    expect(await primary.start()).toBe(true);
    expect([...harness.db.advisoryLocks.values()]).toEqual(["primary"]);

    expect(await secondary.start()).toBe(false);
    expect([...harness.db.advisoryLocks.values()]).toEqual(["primary"]);
    expect(await secondary.runDue()).toBe(0);
    expect(
      harness.calls.filter((call) => call.jobId === "pending-due"),
    ).toHaveLength(0);
    expect(jobById(harness.db, "pending-due").status).toBe("pending");

    await primary.runDue();
    expect(
      harness.calls.filter((call) => call.jobId === "pending-due"),
    ).toHaveLength(1);
    expect(jobById(harness.db, "pending-due").status).toBe("done");

    await primary.shutdown({ timeoutMs: 100 });
    expect(harness.db.advisoryLocks.size).toBe(0);
  });

  it("releases the lock on shutdown so a fresh worker can acquire it and resume pending work", async () => {
    const harness = await createSchedulerHarness({ initialNow: FIXED_NOW });
    const first = harness.createWorker({ ownerId: "first" });

    expect(await first.start()).toBe(true);
    expect([...harness.db.advisoryLocks.values()]).toEqual(["first"]);
    await first.shutdown({ timeoutMs: 100 });
    expect(harness.db.advisoryLocks.size).toBe(0);

    harness.seedJob({
      id: "post-shutdown-due",
      kind: "test.resume",
      dedupeKey: "test:post-shutdown",
      runAt: FIXED_NOW,
      status: "pending",
      attempts: 0,
      maxAttempts: 5,
      lockedUntil: null,
    });
    const fresh = harness.createWorker({ ownerId: "fresh" });
    expect(await fresh.start()).toBe(true);
    expect([...harness.db.advisoryLocks.values()]).toEqual(["fresh"]);

    await fresh.runDue();
    expect(
      harness.calls.filter((call) => call.jobId === "post-shutdown-due"),
    ).toHaveLength(1);
    expect(jobById(harness.db, "post-shutdown-due").status).toBe("done");

    await fresh.shutdown({ timeoutMs: 100 });
    expect(harness.db.advisoryLocks.size).toBe(0);
  });
});
