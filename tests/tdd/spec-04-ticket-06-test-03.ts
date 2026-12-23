import { afterEach, describe, expect, it } from "vitest";
import {
  bindOrderCustomer,
  CUSTOMER_CHAT,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  makeInvoice,
  makeRef,
  makeStateOrder,
  NOW,
  PACKAGE_FILE_NAME,
  READY_TIME,
  runDueTelegramJobs,
  seedDeliverable,
  successfulPaymentUpdate,
  uploadOrderDeliverable,
} from "./spec-04-ticket-06-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-06 Final Payment releases the latest replacement Deliverable", () => {
  it("marks the latest unreleased replacement version delivered and delivers its stored Telegram reference while preserving older versions", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "replace-settle-deliver",
      customerPhone: "+989120006401",
    });
    const invoice = makeInvoice(order.id, {
      id: "invoice-replace-settle-deliver-final",
      amountStars: order.finalPaymentStars,
      payload: "os:invoice:invoice-replace-settle-deliver-final",
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    const original = await seedDeliverable(world, order.id, 1, {
      id: "replace-settle-v1",
      telegramMessageId: 111,
      telegramFileId: "stored-v1-not-latest",
      telegramFileUniqueId: "stored-v1-unique",
      fileSizeBytes: 1001,
      uploadedAt: READY_TIME,
      deliveredAt: null,
    });

    const replacementRef = makeRef({
      messageId: 222,
      fileId: "replacement-v2-stored",
      fileUniqueId: "replacement-v2-unique",
      fileName: PACKAGE_FILE_NAME,
      fileSize: 2345,
    });
    const uploaded = await uploadOrderDeliverable(world, order.id, replacementRef);

    expect(uploaded.version).toMatchObject({
      orderId: order.id,
      version: 2,
      revisionRequestId: null,
      fileName: PACKAGE_FILE_NAME,
      telegramFileId: "replacement-v2-stored",
      fileSizeBytes: 2345,
      uploadedAt: NOW,
      deliveredAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_final_payment");
    expect((await world.deliverables.listVersions(order.id)).map((version: any) => version.version)).toEqual([
      1, 2,
    ]);
    expect(
      (await world.deliverables.listVersions(order.id)).find(
        (version: any) => version.id === original.id,
      ),
    ).toEqual(original);
    expect(await world.deliverables.currentVersion(order.id)).toMatchObject({
      version: 2,
      telegramFileId: "replacement-v2-stored",
    });
    expect(await world.deliverables.firstDeliveredAt(order.id)).toBeNull();
    expect(world.scheduler.jobs).toEqual([]);
    expect(world.gateway.messages).toEqual([]);

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        currency: "XTR",
        telegramPaymentChargeId: "tg-replace-settle",
        providerPaymentChargeId: "provider-replace-settle",
      }),
    );

    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    const settledVersions = await world.deliverables.listVersions(order.id);
    expect(
      settledVersions.find((version: any) => version.id === original.id),
    ).toEqual(original);
    expect(
      settledVersions.find((version: any) => version.version === 2),
    ).toMatchObject({ deliveredAt: NOW });
    expect(await world.deliverables.firstDeliveredAt(order.id)).toEqual(NOW);
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
    const jobs = deliveryJobsFor(world, order.id, 2);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "telegram.send_document",
      dedupeKey: `deliver:${order.id}:2`,
      maxAttempts: 8,
      backoffMs: 5_000,
      status: "pending",
    });

    world.clock.set(NOW);
    expect(await runDueTelegramJobs(world, NOW)).toBeGreaterThanOrEqual(1);
    expect(world.gateway.referenceSendAttempts).toHaveLength(1);
    expect(world.gateway.referenceSendAttempts[0]).toMatchObject({
      chatId: CUSTOMER_CHAT,
      fileId: "replacement-v2-stored",
    });
    expect(world.gateway.referenceSendAttempts[0].uploadPath).toBeUndefined();
    expect(world.gateway.uploadSendAttempts).toEqual([]);
    expect(jobs[0].status).toBe("done");
    expect(
      world.gateway.documents.some(
        (document: any) => document.fileId === "stored-v1-not-latest",
      ),
    ).toBe(false);
  });

  it("exposes the maximum version as current and keeps first delivered time at the earliest released version", async () => {
    const world = createWorld({ initialNow: NOW });

    const first = await world.deliverables.registerVersion({
      orderId: "anchor-order",
      ref: makeRef({ messageId: 1, fileId: "anchor-v1", fileUniqueId: "anchor-u1" }),
    });
    world.clock.advanceMs(60 * 60 * 1000);
    const second = await world.deliverables.registerVersion({
      orderId: "anchor-order",
      ref: makeRef({ messageId: 2, fileId: "anchor-v2", fileUniqueId: "anchor-u2" }),
    });
    world.clock.advanceMs(60 * 60 * 1000);
    const firstRelease = world.clock.now();
    const releasedFirst = await world.deliverables.markDelivered(first.id);

    world.clock.advanceMs(2 * 60 * 60 * 1000);
    const laterRelease = world.clock.now();
    const releasedSecond = await world.deliverables.markDelivered(second.id);
    const unreleased = await world.deliverables.registerVersion({
      orderId: "anchor-order",
      ref: makeRef({ messageId: 3, fileId: "anchor-v3", fileUniqueId: "anchor-u3" }),
    });

    expect(releasedFirst.deliveredAt).toEqual(firstRelease);
    expect(releasedSecond.deliveredAt).toEqual(laterRelease);
    expect(unreleased).toMatchObject({ version: 3, deliveredAt: null });
    expect(await world.deliverables.currentVersion("anchor-order")).toMatchObject({
      id: unreleased.id,
      version: 3,
    });
    expect(await world.deliverables.firstDeliveredAt("anchor-order")).toEqual(
      firstRelease,
    );
    expect(
      (await world.deliverables.listVersions("anchor-order")).map(
        (version: any) => version.version,
      ),
    ).toEqual([1, 2, 3]);
  });
});
