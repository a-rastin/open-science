import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  FIXED_NOW,
  FakeDatabasePool,
  FakeHttpServer,
  cleanupCreatedTempDirs,
  configForTempDir,
  createFileOperations,
  createSchedulerHarness,
  jobById,
  loadAppLifecycleFactory,
  makeWorkspace,
} from "./spec-07-ticket-04-harness";

afterEach(() => {
  cleanupCreatedTempDirs();
});

async function createGracefulShutdownWorld(options: {
  httpDrainTimeoutMs: number;
  schedulerShutdownTimeoutMs: number;
}) {
  const workspace = makeWorkspace();
  const events: string[] = [];
  let releaseHttp!: () => void;
  const httpGate = new Promise<void>((resolve) => {
    releaseHttp = resolve;
  });
  let releaseJob!: () => void;
  const jobGate = new Promise<void>((resolve) => {
    releaseJob = resolve;
  });
  let jobEntered!: () => void;
  const jobEnteredPromise = new Promise<void>((resolve) => {
    jobEntered = resolve;
  });

  writeFileSync(join(workspace.tempDir, "stale.upload"), "stale");
  const fileOperations = createFileOperations(events);
  const httpServer = new FakeHttpServer(events);
  httpServer.inFlight = httpGate;
  const databasePool = new FakeDatabasePool(events);
  const lifecycleFactory = await loadAppLifecycleFactory();
  const schedulerHarness = await createSchedulerHarness({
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
        jobEntered();
        await jobGate;
        events.push("job:active:end");
      },
    },
  });
  const scheduler = schedulerHarness.createWorker({ ownerId: "lifecycle" });
  const lifecycle = lifecycleFactory({
    config: configForTempDir(workspace.tempDir),
    fileOperations,
    httpServer,
    scheduler,
    databasePool,
    httpDrainTimeoutMs: options.httpDrainTimeoutMs,
    schedulerShutdownTimeoutMs: options.schedulerShutdownTimeoutMs,
  });

  return {
    workspace,
    events,
    fileOperations,
    httpServer,
    databasePool,
    schedulerHarness,
    scheduler,
    lifecycle,
    releaseHttp,
    releaseJob,
    jobEnteredPromise,
  };
}

describe("spec-07-ticket-04 application lifecycle graceful shutdown", () => {
  it("stops accepting requests, waits boundedly for in-flight HTTP work and the active job, releases the lock, and closes the pool", async () => {
    const world = await createGracefulShutdownWorld({
      httpDrainTimeoutMs: 500,
      schedulerShutdownTimeoutMs: 500,
    });

    await world.lifecycle.start();
    expect(readdirSync(world.workspace.tempDir)).toEqual([]);

    const runPromise = world.scheduler.runDue();
    await world.jobEnteredPromise;

    let shutdownResolved = false;
    const shutdownPromise = world.lifecycle.shutdown().then(() => {
      shutdownResolved = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(shutdownResolved).toBe(false);
    expect(world.httpServer.accepting).toBe(false);
    expect(world.databasePool.closed).toBe(false);
    expect(world.schedulerHarness.db.advisoryLocks.size).toBe(1);

    world.releaseHttp();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(shutdownResolved).toBe(false);
    expect(world.httpServer.drainCalls).toEqual([500]);
    expect(world.databasePool.closed).toBe(false);

    world.releaseJob();
    await shutdownPromise;
    await runPromise;

    expect(shutdownResolved).toBe(true);
    expect(world.databasePool.closed).toBe(true);
    expect(world.databasePool.closeCalls).toBe(1);
    expect(world.schedulerHarness.db.advisoryLocks.size).toBe(0);
    expect(
      jobById(world.schedulerHarness.db, "next-job").status,
    ).toBe("pending");
    expect(
      world.schedulerHarness.calls.filter((call) => call.jobId === "next-job"),
    ).toHaveLength(0);

    const stopAcceptIdx = world.events.indexOf("http:stop-accepting");
    const drainStartIdx = world.events.indexOf("http:drain:500");
    const drainCompleteIdx = world.events.indexOf("http:drain-complete:500");
    const lockReleaseIdx = world.events.findIndex((event) =>
      event.startsWith("lock:release:"),
    );
    const poolCloseIdx = world.events.indexOf("pool:close");
    expect(stopAcceptIdx).toBeGreaterThanOrEqual(0);
    expect(stopAcceptIdx).toBeLessThan(drainStartIdx);
    expect(drainStartIdx).toBeLessThan(drainCompleteIdx);
    expect(drainCompleteIdx).toBeLessThan(lockReleaseIdx);
    expect(world.events.indexOf("job:active:end")).toBeLessThan(lockReleaseIdx);
    expect(lockReleaseIdx).toBeLessThan(poolCloseIdx);
  });

  it("bounds HTTP drain and active-job waiting when work does not finish, still releasing the lock and closing the pool", async () => {
    const world = await createGracefulShutdownWorld({
      httpDrainTimeoutMs: 30,
      schedulerShutdownTimeoutMs: 30,
    });

    await world.lifecycle.start();
    const runPromise = world.scheduler.runDue();
    await world.jobEnteredPromise;

    const startedAt = Date.now();
    await world.lifecycle.shutdown();
    const elapsed = Date.now() - startedAt;

    expect(elapsed).toBeGreaterThanOrEqual(25);
    expect(elapsed).toBeLessThan(2_000);
    expect(world.httpServer.drainCalls).toEqual([30]);
    expect(world.httpServer.accepting).toBe(false);
    expect(world.databasePool.closed).toBe(true);
    expect(world.databasePool.closeCalls).toBe(1);
    expect(world.schedulerHarness.db.advisoryLocks.size).toBe(0);
    expect(
      jobById(world.schedulerHarness.db, "next-job").status,
    ).toBe("pending");
    expect(
      world.schedulerHarness.calls.filter((call) => call.jobId === "next-job"),
    ).toHaveLength(0);

    const drainCompleteIdx = world.events.indexOf("http:drain-complete:30");
    const lockReleaseIdx = world.events.findIndex((event) =>
      event.startsWith("lock:release:"),
    );
    const poolCloseIdx = world.events.indexOf("pool:close");
    expect(world.events.indexOf("http:stop-accepting")).toBeLessThan(
      world.events.indexOf("http:drain:30"),
    );
    expect(world.events.indexOf("http:drain:30")).toBeLessThan(drainCompleteIdx);
    expect(drainCompleteIdx).toBeLessThan(lockReleaseIdx);
    expect(lockReleaseIdx).toBeLessThan(poolCloseIdx);

    world.releaseHttp();
    world.releaseJob();
    await runPromise;
  });
});
