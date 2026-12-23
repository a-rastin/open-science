import { afterEach, describe, expect, it } from "vitest";
import {
  DELIVERY_CHAT_ID,
  NOW,
  PACKAGE_FILE_NAME,
  cleanupCreatedTempDirs,
  createDeliverablesRuntime,
} from "./spec-04-ticket-01-harness";

afterEach(cleanupCreatedTempDirs);

function makeRef(messageId: number, overrides: Record<string, any> = {}) {
  return {
    chatId: DELIVERY_CHAT_ID,
    messageId,
    fileId: `tg-file-${messageId}`,
    fileUniqueId: `tg-unique-${messageId}`,
    fileName: PACKAGE_FILE_NAME,
    fileSize: 2048 + messageId,
    ...overrides,
  };
}

describe("spec-04-ticket-01 Deliverable version metadata and append-only storage", () => {
  it("registers the first version as 1 with deliveredAt null, Telegram reference metadata, and the upload time", async () => {
    const runtime = createDeliverablesRuntime({ initialNow: NOW });
    const ref = makeRef(41);

    const version = await runtime.deliverables.registerVersion({
      orderId: "order-1",
      ref,
    });

    expect(version).toMatchObject({
      id: expect.any(String),
      orderId: "order-1",
      version: 1,
      revisionRequestId: null,
      fileName: PACKAGE_FILE_NAME,
      telegramChatId: DELIVERY_CHAT_ID,
      telegramMessageId: 41,
      telegramFileId: "tg-file-41",
      telegramFileUniqueId: "tg-unique-41",
      fileSizeBytes: 2089,
      uploadedAt: NOW,
      deliveredAt: null,
    });
    expect(runtime.repository.all()).toHaveLength(1);
    expect(runtime.repository.all()[0]).toEqual(version);
    for (const value of Object.values(version)) {
      expect(value instanceof Uint8Array || Buffer.isBuffer(value)).toBe(false);
    }
  });

  it("appends versions per Order starting at 1 without mutating or deleting earlier versions", async () => {
    const runtime = createDeliverablesRuntime({ initialNow: NOW });

    const first = await runtime.deliverables.registerVersion({
      orderId: "order-a",
      ref: makeRef(1),
    });
    runtime.clock.advanceMs(60_000);
    const second = await runtime.deliverables.registerVersion({
      orderId: "order-a",
      ref: makeRef(2),
    });
    const otherOrder = await runtime.deliverables.registerVersion({
      orderId: "order-b",
      ref: makeRef(3),
    });

    expect([first.version, second.version, otherOrder.version]).toEqual([1, 2, 1]);
    expect(second.uploadedAt).toEqual(new Date(NOW.getTime() + 60_000));

    const versionsA = await runtime.deliverables.listVersions("order-a");
    expect(versionsA.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versionsA[0]).toEqual(first);
    expect(versionsA[0].telegramMessageId).toBe(1);
    expect(versionsA[1]).toEqual(second);

    const versionsB = await runtime.deliverables.listVersions("order-b");
    expect(versionsB.map((version: any) => version.version)).toEqual([1]);

    expect(await runtime.deliverables.currentVersion("order-a")).toMatchObject({
      id: second.id,
      version: 2,
    });
    expect(await runtime.deliverables.currentVersion("order-b")).toMatchObject({
      id: otherOrder.id,
      version: 1,
    });
    expect(runtime.repository.all()).toHaveLength(3);
  });

  it("rejects a second Deliverable version associated with the same Revision Request", async () => {
    const runtime = createDeliverablesRuntime({ initialNow: NOW });
    await runtime.deliverables.registerVersion({
      orderId: "order-a",
      ref: makeRef(1),
      revisionRequestId: "revision-1",
    });
    const before = runtime.repository.snapshot();

    await expect(
      runtime.deliverables.registerVersion({
        orderId: "order-b",
        ref: makeRef(2),
        revisionRequestId: "revision-1",
      }),
    ).rejects.toBeInstanceOf(Error);

    expect(runtime.repository.snapshot()).toEqual(before);
    expect(await runtime.deliverables.listVersions("order-b")).toEqual([]);
  });

  it("keeps Order/version numbering unique when two registrations race", async () => {
    const runtime = createDeliverablesRuntime({ initialNow: NOW });

    const results = await Promise.allSettled([
      runtime.deliverables.registerVersion({
        orderId: "order-race",
        ref: makeRef(1),
      }),
      runtime.deliverables.registerVersion({
        orderId: "order-race",
        ref: makeRef(2),
      }),
    ]);

    const versions = await runtime.deliverables.listVersions("order-race");
    const numbers = versions.map((version: any) => version.version);

    expect(numbers.length).toBeGreaterThanOrEqual(1);
    expect(numbers.length).toBeLessThanOrEqual(2);
    expect(numbers[0]).toBe(1);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers).toEqual([...numbers].sort((left, right) => left - right));
    for (const rejected of results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    )) {
      expect(rejected.reason).toBeInstanceOf(Error);
    }
  });
});

describe("spec-04-ticket-01 Deliverable release timestamps and queries", () => {
  it("sets deliveredAt only on release and exposes the minimum delivered time across versions", async () => {
    const runtime = createDeliverablesRuntime({ initialNow: NOW });
    const first = await runtime.deliverables.registerVersion({
      orderId: "order-release",
      ref: makeRef(1),
    });
    runtime.clock.advanceMs(10 * 60 * 1000);
    const second = await runtime.deliverables.registerVersion({
      orderId: "order-release",
      ref: makeRef(2),
    });

    expect(await runtime.deliverables.firstDeliveredAt("order-release")).toBeNull();

    const firstDeliveredAt = runtime.clock.now();
    await runtime.deliverables.markDelivered(first.id);
    expect(await runtime.deliverables.firstDeliveredAt("order-release")).toEqual(
      firstDeliveredAt,
    );

    runtime.clock.advanceMs(60 * 60 * 1000);
    const secondDeliveredAt = runtime.clock.now();
    await runtime.deliverables.markDelivered(second.id);

    expect(await runtime.deliverables.firstDeliveredAt("order-release")).toEqual(
      firstDeliveredAt,
    );

    const versions = await runtime.deliverables.listVersions("order-release");
    expect(versions[0]).toMatchObject({
      id: first.id,
      deliveredAt: firstDeliveredAt,
    });
    expect(versions[1]).toMatchObject({
      id: second.id,
      deliveredAt: secondDeliveredAt,
    });

    runtime.clock.advanceMs(60 * 60 * 1000);
    const third = await runtime.deliverables.registerVersion({
      orderId: "order-release",
      ref: makeRef(3),
    });
    expect(third.deliveredAt).toBeNull();
    expect(await runtime.deliverables.firstDeliveredAt("order-release")).toEqual(
      firstDeliveredAt,
    );
  });
});
