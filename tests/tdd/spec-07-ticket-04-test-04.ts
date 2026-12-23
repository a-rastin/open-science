import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  createSchedulerHarness,
  jobById,
} from "./spec-07-ticket-04-harness";

describe("spec-07-ticket-04 graceful scheduler shutdown", () => {
  it("stops claiming new jobs and waits for the active job before releasing the lock", async () => {
    const events: string[] = [];
    let releaseActive!: () => void;
    const activeGate = new Promise<void>((resolve) => {
      releaseActive = resolve;
    });
    let activeEntered!: () => void;
    const entered = new Promise<void>((resolve) => {
      activeEntered = resolve;
    });
    const harness = await createSchedulerHarness({
      initialNow: FIXED_NOW,
      events,
      jobs: [
        {
          id: "active-job",
          kind: "test.active",
          dedupeKey: "test:active",
          runAt: FIXED_NOW,
          status: "pending",
          attempts: 0,
          maxAttempts: 5,
          lockedUntil: null,
        },
        {
          id: "next-job",
          kind: "test.resume",
          dedupeKey: "test:next",
          runAt: FIXED_NOW,
          status: "pending",
          attempts: 0,
          maxAttempts: 5,
          lockedUntil: null,
        },
      ],
      handlers: {
        "test.active": async () => {
          events.push("job:active:start");
          activeEntered();
          await activeGate;
          events.push("job:active:end");
        },
      },
    });
    const worker = harness.createWorker({ ownerId: "drain-worker" });

    expect(await worker.start()).toBe(true);
    const runPromise = worker.runDue();
    await entered;

    let shutdownResolved = false;
    const shutdownPromise = worker
      .shutdown({ timeoutMs: 500 })
      .then(() => {
        shutdownResolved = true;
      });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(shutdownResolved).toBe(false);
    expect(harness.db.advisoryLocks.size).toBe(1);

    releaseActive();
    await shutdownPromise;
    await runPromise;

    expect(shutdownResolved).toBe(true);
    expect(events.indexOf("job:active:end")).toBeLessThan(
      events.findIndex((event) => event.startsWith("lock:release:")),
    );
    expect(harness.db.advisoryLocks.size).toBe(0);
    expect(jobById(harness.db, "active-job").status).toBe("done");
    expect(jobById(harness.db, "next-job").status).toBe("pending");
    expect(
      harness.calls.filter((call) => call.jobId === "next-job"),
    ).toHaveLength(0);
  });

  it("bounds waiting for an active job and still releases the lock when it does not finish in time", async () => {
    const events: string[] = [];
    let releaseActive!: () => void;
    const activeGate = new Promise<void>((resolve) => {
      releaseActive = resolve;
    });
    let activeEntered!: () => void;
    const entered = new Promise<void>((resolve) => {
      activeEntered = resolve;
    });
    const harness = await createSchedulerHarness({
      initialNow: FIXED_NOW,
      events,
      jobs: [
        {
          id: "stuck-job",
          kind: "test.stuck",
          dedupeKey: "test:stuck",
          runAt: FIXED_NOW,
          status: "pending",
          attempts: 0,
          maxAttempts: 5,
          lockedUntil: null,
        },
        {
          id: "next-job",
          kind: "test.resume",
          dedupeKey: "test:next-after-stuck",
          runAt: FIXED_NOW,
          status: "pending",
          attempts: 0,
          maxAttempts: 5,
          lockedUntil: null,
        },
      ],
      handlers: {
        "test.stuck": async () => {
          events.push("job:stuck:start");
          activeEntered();
          await activeGate;
          events.push("job:stuck:end");
        },
      },
    });
    const worker = harness.createWorker({ ownerId: "bounded-worker" });

    expect(await worker.start()).toBe(true);
    const runPromise = worker.runDue();
    await entered;

    const startedAt = Date.now();
    await worker.shutdown({ timeoutMs: 30 });
    const elapsed = Date.now() - startedAt;

    expect(elapsed).toBeGreaterThanOrEqual(15);
    expect(elapsed).toBeLessThan(2_000);
    expect(harness.db.advisoryLocks.size).toBe(0);
    expect(jobById(harness.db, "next-job").status).toBe("pending");
    expect(
      harness.calls.filter((call) => call.jobId === "next-job"),
    ).toHaveLength(0);

    releaseActive();
    await runPromise;
  });
});
