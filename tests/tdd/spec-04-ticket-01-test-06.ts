import { afterEach, describe, expect, it } from "vitest";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  NOW,
  cleanupCreatedTempDirs,
  cleanupStaleTempFiles,
  loggedInWorld,
  makeStateOrder,
  makeTempDir,
  postUpload,
  tempEntries,
} from "./spec-04-ticket-01-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-01 upload serialization and temporary-file lifecycle", () => {
  it(
    "serializes package uploads to one in flight per process while using distinct temporary paths and cleaning them",
    async () => {
      const orderA = makeStateOrder("in_progress", {
        id: "upload-serial-a",
        customerPhone: "+989120001001",
        readyAt: null,
      });
      const orderB = makeStateOrder("in_progress", {
        id: "upload-serial-b",
        customerPhone: "+989120001002",
        readyAt: null,
      });
      const { world, login } = await loggedInWorld({
        initialNow: NOW,
        orders: [orderA, orderB],
      });
      let releaseGate!: () => void;
      world.gateway.sendDocumentGate = new Promise<void>((resolve) => {
        releaseGate = resolve;
      });

      const firstPromise = postUpload(world, login.rawSessionToken, orderA.id, {
        csrfToken: login.csrfToken,
      });
      await world.gateway.waitForUploads(1, 3000);
      const secondPromise = postUpload(world, login.rawSessionToken, orderB.id, {
        csrfToken: login.csrfToken,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(world.gateway.uploadCalls).toHaveLength(1);
      expect(world.gateway.maxConcurrentUploads).toBe(1);
      expect(tempEntries(world.tempDir).length).toBeLessThanOrEqual(1);

      releaseGate();
      const [firstResponse, secondResponse] = await Promise.all([
        firstPromise,
        secondPromise,
      ]);

      expect(firstResponse.statusCode).toBe(303);
      expect(secondResponse.statusCode).toBe(303);
      expect(world.gateway.uploadCalls).toHaveLength(2);
      expect(world.gateway.maxConcurrentUploads).toBe(1);
      const uploadPaths = world.gateway.uploadCalls.map((call) => call.uploadPath);
      expect(new Set(uploadPaths).size).toBe(2);
      for (const uploadPath of uploadPaths) {
        expect(existsSync(uploadPath)).toBe(false);
      }
      expect(tempEntries(world.tempDir)).toEqual([]);

      const versions = world.deliverablesRepository.all();
      const versionsA = versions.filter((version) => version.orderId === orderA.id);
      const versionsB = versions.filter((version) => version.orderId === orderB.id);
      expect(versionsA).toHaveLength(1);
      expect(versionsA[0].version).toBe(1);
      expect(versionsB).toHaveLength(1);
      expect(versionsB[0].version).toBe(1);
      expect((await world.orders.get(orderA.id))?.state).toBe("awaiting_final_payment");
      expect((await world.orders.get(orderB.id))?.state).toBe("awaiting_final_payment");
      expect(world.gateway.deletedMessages).toEqual([]);
      for (const version of versions) {
        for (const value of Object.values(version)) {
          expect(value instanceof Uint8Array || Buffer.isBuffer(value)).toBe(false);
        }
      }
    },
    20_000,
  );

  it("cleans stale temporary files under TEMP_DIR", async () => {
    const dir = makeTempDir();
    writeFileSync(join(dir, "stale-upload-1.zip"), "stale bytes");
    writeFileSync(join(dir, "stale-upload-2.part"), "more stale bytes");

    await cleanupStaleTempFiles(dir);

    expect(tempEntries(dir)).toEqual([]);
  });
});
