import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_PACKAGE_BYTES,
  buildZip,
  cleanupCreatedTempDirs,
  createInRevisionWorld,
  postUpload,
  stateSnapshot,
  tempEntries,
  validPackageEntries,
} from "./spec-05-ticket-06-harness";
import { header, loginViaHttp } from "./spec-03-ticket-02-harness";

afterEach(cleanupCreatedTempDirs);

async function revisionUploadFailureWorld(id: string) {
  const scenario = await createInRevisionWorld(id);
  const login = await loginViaHttp(scenario.world as any);
  return { ...scenario, login };
}

describe("spec-05-ticket-06 failed Revision uploads reuse validation, limits, relay, and cleanup", () => {
  it("rejects an invalid revised package with PACKAGE_INVALID, Persian copy, no new version, and temporary cleanup", async () => {
    const { world, order, request, original, login } = await revisionUploadFailureWorld(
      "revision-upload-invalid",
    );
    const before = stateSnapshot(world);
    const messagesBefore = world.gateway.messages.length;
    const scheduleCallsBefore = world.scheduler.scheduleCalls;
    const documentsBefore = structuredClone(world.gateway.documents);

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      entries: validPackageEntries({ omit: ["slides.html"] }),
      csrfToken: login.csrfToken,
    });

    expect([200, 400, 422]).toContain(response.statusCode);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(String(response.body)).toContain("PACKAGE_INVALID");
    expect(String(response.body)).toMatch(/[\u0600-\u06FF]/);
    expect(String(response.body)).toContain(order.title);
    expect(header(response, "location")).toBeUndefined();
    expect(world.gateway.uploadCalls).toEqual([]);
    expect(world.gateway.deletedMessages).toEqual([]);
    expect(world.gateway.documents).toEqual(documentsBefore);
    expect(world.deliverablesRepository.all()).toEqual([original]);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "confirmed",
      fulfilledAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(stateSnapshot(world)).toEqual(before);
    expect(world.scheduler.scheduleCalls).toBe(scheduleCallsBefore);
    expect(world.gateway.messages).toHaveLength(messagesBefore);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  it("re-renders a Persian relay error with no new version or state change when Telegram fails", async () => {
    const { world, order, request, original, login } = await revisionUploadFailureWorld(
      "revision-upload-relay-failure",
    );
    world.gateway.sendDocumentError = new Error("Telegram is unavailable");
    const before = stateSnapshot(world);
    const messagesBefore = world.gateway.messages.length;
    const scheduleCallsBefore = world.scheduler.scheduleCalls;

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      zip: buildZip(validPackageEntries()),
      csrfToken: login.csrfToken,
    });

    expect([200, 502]).toContain(response.statusCode);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(String(response.body)).toMatch(/[\u0600-\u06FF]/);
    expect(header(response, "location")).toBeUndefined();
    expect(world.gateway.uploadCalls).toHaveLength(1);
    expect(world.gateway.documents).toEqual([]);
    expect(world.gateway.deletedMessages).toEqual([]);
    expect(world.deliverablesRepository.all()).toEqual([original]);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "confirmed",
      fulfilledAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(stateSnapshot(world)).toEqual(before);
    expect(world.scheduler.scheduleCalls).toBe(scheduleCallsBefore);
    expect(world.gateway.messages).toHaveLength(messagesBefore);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  it(
    "rejects an oversized revised package with PACKAGE_TOO_LARGE, Persian copy, no new version, and temporary cleanup",
    async () => {
      const { world, order, request, original, login } = await revisionUploadFailureWorld(
        "revision-upload-oversize",
      );
      const before = stateSnapshot(world);
      const messagesBefore = world.gateway.messages.length;

      const response = await postUpload(world, login.rawSessionToken, order.id, {
        zip: Buffer.alloc(MAX_PACKAGE_BYTES + 1, 0x41),
        csrfToken: login.csrfToken,
      });

      expect([200, 413]).toContain(response.statusCode);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(String(response.body)).toContain("PACKAGE_TOO_LARGE");
      expect(String(response.body)).toMatch(/[\u0600-\u06FF]/);
      expect(header(response, "location")).toBeUndefined();
      expect(world.gateway.uploadCalls).toEqual([]);
      expect(world.deliverablesRepository.all()).toEqual([original]);
      expect(await world.revisions.get(request.id)).toMatchObject({
        status: "confirmed",
        fulfilledAt: null,
      });
      expect((await world.orders.get(order.id))?.state).toBe("in_revision");
      expect(stateSnapshot(world)).toEqual(before);
      expect(world.gateway.messages).toHaveLength(messagesBefore);
      expect(tempEntries(world.tempDir)).toEqual([]);
    },
    30_000,
  );
});
