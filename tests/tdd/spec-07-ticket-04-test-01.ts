import { afterEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  FIXED_NOW,
  FakeDatabasePool,
  FakeHttpServer,
  cleanupCreatedTempDirs,
  configForTempDir,
  createFileOperations,
  createSchedulerHarness,
  loadAppLifecycleFactory,
  makeWorkspace,
} from "./spec-07-ticket-04-harness";

afterEach(() => {
  cleanupCreatedTempDirs();
});

async function createLifecycleWorld() {
  const workspace = makeWorkspace();
  const events: string[] = [];
  const fileOperations = createFileOperations(events);
  const httpServer = new FakeHttpServer(events);
  const databasePool = new FakeDatabasePool(events);
  const lifecycleFactory = await loadAppLifecycleFactory();
  const schedulerHarness = await createSchedulerHarness({
    initialNow: FIXED_NOW,
    events,
  });
  const scheduler = schedulerHarness.createWorker({ ownerId: "boot-worker" });
  const lifecycle = lifecycleFactory({
    config: configForTempDir(workspace.tempDir),
    fileOperations,
    httpServer,
    scheduler,
    databasePool,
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
  };
}

describe("spec-07-ticket-04 startup temporary-file cleanup", () => {
  it("removes stale temporary upload files under TEMP_DIR without touching unrelated or durable files", async () => {
    const world = await createLifecycleWorld();
    const durablePath = join(world.workspace.durableDir, "durable-state.json");
    const unrelatedPath = join(world.workspace.root, "unrelated.txt");

    writeFileSync(join(world.workspace.tempDir, "stale-upload-1.zip"), "stale");
    writeFileSync(join(world.workspace.tempDir, "stale-upload-2.part"), "stale");
    writeFileSync(join(world.workspace.tempDir, "00000000-uuid.upload"), "upload");
    writeFileSync(durablePath, '{"kept":true}');
    writeFileSync(unrelatedPath, "unrelated durable notes");

    await world.lifecycle.start();

    expect(readdirSync(world.workspace.tempDir)).toEqual([]);
    expect(existsSync(durablePath)).toBe(true);
    expect(readFileSync(durablePath, "utf8")).toBe('{"kept":true}');
    expect(existsSync(unrelatedPath)).toBe(true);
    expect(readFileSync(unrelatedPath, "utf8")).toBe("unrelated durable notes");

    expect(world.fileOperations.readdirCalls).toContain(world.workspace.tempDir);
    const removed = world.fileOperations.removedPaths;
    expect(removed.length).toBeGreaterThanOrEqual(3);
    for (const target of removed) {
      const fromTempDir = relative(world.workspace.tempDir, target);
      expect(fromTempDir.startsWith("..")).toBe(false);
      expect(target.includes("durable")).toBe(false);
    }

    await world.lifecycle.shutdown();
  });

  it("runs cleanup before accepting requests and before starting the scheduler", async () => {
    const world = await createLifecycleWorld();
    writeFileSync(join(world.workspace.tempDir, "stale.upload"), "stale");

    await world.lifecycle.start();

    const readIdx = world.events.findIndex((event) =>
      event.startsWith("file:readdir:"),
    );
    const removeIdx = world.events.findIndex((event) =>
      event.startsWith("file:remove:"),
    );
    const httpStartIdx = world.events.indexOf("http:start");
    const lockIdx = world.events.findIndex((event) =>
      event.startsWith("lock:acquire:"),
    );

    expect(readIdx).toBeGreaterThanOrEqual(0);
    expect(removeIdx).toBeGreaterThan(readIdx);
    expect(httpStartIdx).toBeGreaterThan(removeIdx);
    expect(lockIdx).toBeGreaterThan(httpStartIdx);
    expect(world.httpServer.accepting).toBe(true);
    expect(world.schedulerHarness.db.advisoryLocks.size).toBe(1);

    await world.lifecycle.shutdown();
  });
});
