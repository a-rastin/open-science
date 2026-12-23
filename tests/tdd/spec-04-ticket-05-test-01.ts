import { afterEach, describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  DELIVERY_CHAT_ID,
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  finalPaymentScenario,
  runDueTelegramJobs,
  seedDeliverable,
  settleWithDeliveryJob,
  stateSnapshot,
} from "./spec-04-ticket-05-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-05 telegram.send_document delivery handler", () => {
  it("sends the stored Deliverable reference to the Customer chat by file id without uploading package bytes from the VPS", async () => {
    const { order, invoice } = finalPaymentScenario(
      "deliver-stored-reference",
      "+989120005101",
    );
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1, {
      telegramFileId: "stored-file-v1",
      deliveredAt: null,
    });
    const current = await seedDeliverable(world, order.id, 2, {
      telegramChatId: DELIVERY_CHAT_ID,
      telegramMessageId: 777,
      telegramFileId: "stored-file-v2",
      telegramFileUniqueId: "stored-unique-v2",
      fileSizeBytes: 4096,
      deliveredAt: null,
    });

    await settleWithDeliveryJob(world, order, invoice);

    const [job] = deliveryJobsFor(world, order.id, 2);
    expect(job).toMatchObject({
      kind: "telegram.send_document",
      dedupeKey: `deliver:${order.id}:2`,
      maxAttempts: 8,
      backoffMs: 5_000,
      status: "pending",
    });
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
    expect(
      (await world.deliverables.listVersions(order.id)).find(
        (version: any) => version.id === current.id,
      )?.deliveredAt,
    ).toEqual(NOW);

    const uploadsBefore = world.gateway.uploadCalls.length;
    const beforeDelivery = stateSnapshot(world);
    world.clock.set(NOW);

    const ran = await runDueTelegramJobs(world, NOW);

    expect(ran).toBeGreaterThanOrEqual(1);
    expect(world.gateway.uploadCalls).toHaveLength(uploadsBefore);
    expect(world.gateway.referenceSendAttempts).toHaveLength(1);
    const send = world.gateway.referenceSendAttempts[0];
    expect(send).toMatchObject({
      chatId: CUSTOMER_CHAT,
      fileId: "stored-file-v2",
    });
    expect(send.uploadPath).toBeUndefined();
    expect(send.chatId).not.toBe(DELIVERY_CHAT_ID);
    expect(world.gateway.documents).toEqual([
      expect.objectContaining({
        chatId: CUSTOMER_CHAT,
        fileId: "stored-file-v2",
      }),
    ]);
    expect(job.status).toBe("done");
    expect(job.attempts).toBe(1);
    expect(job.lastError).toBeNull();

    const afterDelivery = stateSnapshot(world);
    expect(afterDelivery.orders).toEqual(beforeDelivery.orders);
    expect(afterDelivery.payments).toEqual(beforeDelivery.payments);
    expect(afterDelivery.deliverables).toEqual(beforeDelivery.deliverables);
    expect(afterDelivery.conversations).toEqual(beforeDelivery.conversations);

    const later = new Date(NOW.getTime() + 60 * 60 * 1000);
    world.clock.set(later);
    expect(await runDueTelegramJobs(world, later)).toBe(0);
    expect(world.gateway.referenceSendAttempts).toHaveLength(1);
  });

  it("uses the job's stored version metadata rather than the package file on disk", async () => {
    const { order, invoice } = finalPaymentScenario(
      "deliver-version-metadata",
      "+989120005102",
    );
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1, {
      telegramFileId: "metadata-file-v1",
      fileName: "proposal.zip",
      fileSizeBytes: 3333,
      deliveredAt: null,
    });

    await settleWithDeliveryJob(world, order, invoice);
    const [job] = deliveryJobsFor(world, order.id, 1);
    expect(job).toBeDefined();

    world.clock.set(NOW);
    await runDueTelegramJobs(world, NOW);

    expect(world.gateway.referenceSendAttempts).toEqual([
      expect.objectContaining({
        chatId: CUSTOMER_CHAT,
        fileId: "metadata-file-v1",
      }),
    ]);
    expect(world.gateway.referenceSendAttempts[0].uploadPath).toBeUndefined();
    expect(world.gateway.uploadSendAttempts).toEqual([]);
    expect(job.status).toBe("done");
  });
});
