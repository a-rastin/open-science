import { describe, expect, it } from "vitest";
import {
  CONFIRMED_AT,
  CUSTOMER_CHAT,
  DELIVERY_CHAT_ID,
  NOW,
  PACKAGE_FILE_NAME,
  READY_TIME,
  TURNAROUND_MS,
  bindOrderCustomer,
  createInRevisionWorld,
  createWorld,
  deliveryJobsFor,
  makeConfirmedRevision,
  makeRef,
  makeStateOrder,
  seedDeliverable,
  seedRevision,
  uploadOrderDeliverable,
} from "./spec-05-ticket-06-harness";

describe("spec-05-ticket-06 transactional Revision fulfilment", () => {
  it("registers a new version linked to the Confirmed request, marks it delivered, fulfils the request, returns the Order to Delivered, and sends the package to the Customer chat", async () => {
    const { world, order, request, original } = await createInRevisionWorld("revision-fulfil");
    const ref = makeRef({
      messageId: 222,
      fileId: "revision-v2-file",
      fileUniqueId: "revision-v2-unique",
      fileName: PACKAGE_FILE_NAME,
      fileSize: 2345,
    });

    await uploadOrderDeliverable(world, order.id, ref);

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versions[0]).toEqual(original);
    const created = versions[1];
    expect(created).toMatchObject({
      id: expect.any(String),
      orderId: order.id,
      version: 2,
      revisionRequestId: request.id,
      fileName: PACKAGE_FILE_NAME,
      telegramChatId: DELIVERY_CHAT_ID,
      telegramMessageId: 222,
      telegramFileId: "revision-v2-file",
      telegramFileUniqueId: "revision-v2-unique",
      fileSizeBytes: 2345,
      uploadedAt: NOW,
      deliveredAt: NOW,
    });

    expect(await world.revisions.get(request.id)).toMatchObject({
      id: request.id,
      orderId: order.id,
      status: "fulfilled",
      fulfilledAt: NOW,
      chargeKind: "free",
      confirmedAt: CONFIRMED_AT,
      turnaroundDeadlineAt: new Date(CONFIRMED_AT.getTime() + TURNAROUND_MS),
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(await world.deliverables.firstDeliveredAt(order.id)).toEqual(READY_TIME);

    const jobs = deliveryJobsFor(world, order.id, 2);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "telegram.send_document",
      dedupeKey: `deliver:${order.id}:2`,
      runAt: NOW,
      status: "pending",
    });

    await world.operations.handleJob(jobs[0]);
    expect(world.gateway.referenceCalls).toHaveLength(1);
    expect(world.gateway.referenceCalls[0]).toMatchObject({
      chatId: CUSTOMER_CHAT,
      fileId: "revision-v2-file",
    });
    expect(world.gateway.referenceCalls[0].uploadPath).toBeUndefined();
  });

  it("numbers the revision Deliverable version as the previous maximum plus one when older versions have gaps", async () => {
    const order = makeStateOrder("in_revision", {
      id: "revision-gap-numbering",
      readyAt: READY_TIME,
      title: "سفارش شماره‌گذاری بازنگری",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    const first = await seedDeliverable(world, order.id, 1, {
      id: "gap-v1",
      deliveredAt: READY_TIME,
    });
    const third = await seedDeliverable(world, order.id, 3, {
      id: "gap-v3",
      deliveredAt: READY_TIME,
    });
    bindOrderCustomer(world, order);
    const request = makeConfirmedRevision(order.id, {
      id: "revision-gap-numbering",
    });
    seedRevision(world, request);

    await uploadOrderDeliverable(
      world,
      order.id,
      makeRef({
        messageId: 301,
        fileId: "gap-revision-file",
        fileUniqueId: "gap-revision-unique",
      }),
    );

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 3, 4]);
    expect(versions.find((version: any) => version.id === first.id)).toEqual(first);
    expect(versions.find((version: any) => version.id === third.id)).toEqual(third);
    expect(versions.find((version: any) => version.version === 4)).toMatchObject({
      orderId: order.id,
      version: 4,
      revisionRequestId: request.id,
      telegramFileId: "gap-revision-file",
      uploadedAt: NOW,
      deliveredAt: NOW,
    });
    expect(await world.deliverables.firstDeliveredAt(order.id)).toEqual(READY_TIME);
  });
});
