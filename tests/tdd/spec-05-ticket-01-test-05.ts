
import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  DAY_MS,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  createWorld,
  dataSnapshot,
  findOrderAction,
  forwardJobsFor,
  hasButtonLabel,
  makeDocx,
  makeStateOrder,
  openOrderDetail,
  seedDeliverable,
  seedRevision,
  sendCustomerCallback,
  sendCustomerDocx,
  sendCustomerMessage,
  textOf,
} from "./spec-05-ticket-01-harness";

function deliveredOrder(id: string) {
  return makeStateOrder("delivered", {
    id,
    readyAt: READY_TIME,
    title: `سفارش ${id}`,
  });
}

async function botWorld(id: string, initialNow = NOW) {
  const order = deliveredOrder(id);
  const world = createWorld({ initialNow, orders: [order] });
  await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
  bindOrderCustomer(world, order);
  return { world, order };
}

async function startRevisionIntake(
  world: ReturnType<typeof createWorld>,
  orderId: string,
) {
  const data = await findOrderAction(world, orderId, "درخواست بازنگری");
  const mark = world.gateway.messages.length;
  await sendCustomerCallback(world, data);
  return { data, messages: world.gateway.messages.slice(mark) };
}

describe("spec-05-ticket-01 bot revision action and intake flow", () => {
  it("shows درخواست بازنگری on a Delivered Order with no active request, sets revision_intake, and prompts for text or .docx", async () => {
    const { world, order } = await botWorld("rev-bot-action");
    const detail = await openOrderDetail(world, order.id);

    expect(hasButtonLabel(detail, "درخواست بازنگری")).toBe(true);
    const before = dataSnapshot(world);
    const { messages } = await startRevisionIntake(world, order.id);

    expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe("revision_intake");
    const prompt = textOf(messages);
    expect(prompt).toMatch(/[\u0600-\u06FF]/);
    expect(prompt).toMatch(/متن/);
    expect(prompt).toMatch(/docx/i);
    expect(world.revisionsRepository.allRequests()).toEqual([]);
    expect(before.orders).toEqual(world.ordersRepository.snapshot());
    expect(before.payments).toEqual(world.paymentsRepository.snapshot());
    expect(before.scheduler).toEqual(world.scheduler.snapshot());
  });

  it("hides درخواست بازنگری while a Submitted request is active and shows edit and withdraw actions", async () => {
    const { world, order } = await botWorld("rev-bot-active-actions");
    seedRevision(world, {
      id: "rev-active-actions",
      orderId: order.id,
      status: "submitted",
      contentText: "درخواست فعال",
      feeRequired: false,
      createdAt: NOW,
      updatedAt: NOW,
    });

    const detail = await openOrderDetail(world, order.id);

    expect(hasButtonLabel(detail, "درخواست بازنگری")).toBe(false);
    expect(hasButtonLabel(detail, "ویرایش درخواست بازنگری")).toBe(true);
    expect(hasButtonLabel(detail, "پس گرفتن درخواست")).toBe(true);
  });

  it("creates a Submitted request from bot text and replaces its text on subsequent intake messages", async () => {
    const { world, order } = await botWorld("rev-bot-text");
    await startRevisionIntake(world, order.id);

    await sendCustomerMessage(world, "متن نخست بازنگری");
    const first = await world.revisions.findActiveForOrder(order.id);
    expect(first).toMatchObject({
      orderId: order.id,
      status: "submitted",
      contentText: "متن نخست بازنگری",
      feeRequired: false,
    });

    await sendCustomerMessage(world, "متن دوم بازنگری");
    const second = await world.revisions.findActiveForOrder(order.id);
    expect(second?.id).toBe(first?.id);
    expect(second?.contentText).toBe("متن دوم بازنگری");
    expect(world.revisionsRepository.allRequests()).toHaveLength(1);
    expect(forwardJobsFor(world, first!.id)).toEqual([]);
  });

  it("accepts .docx-only and text-plus-.docx intake messages with stored metadata", async () => {
    const docxOnly = await botWorld("rev-bot-docx-only");
    await startRevisionIntake(docxOnly.world, docxOnly.order.id);
    const onlyDoc = makeDocx({
      fileId: "f-bot-only",
      fileUniqueId: "u-bot-only",
      fileName: "only.DOCX",
      fileSize: 2048,
    });
    await sendCustomerDocx(docxOnly.world, onlyDoc);
    const docRequest = await docxOnly.world.revisions.findActiveForOrder(docxOnly.order.id);
    expect(docRequest).toMatchObject({
      status: "submitted",
      contentText: null,
      docxFileId: "f-bot-only",
      docxFileUniqueId: "u-bot-only",
      docxFileName: "only.DOCX",
      docxFileSize: 2048,
      docxUpdatedAt: NOW,
    });

    const both = await botWorld("rev-bot-both");
    await startRevisionIntake(both.world, both.order.id);
    await sendCustomerMessage(both.world, "متن همراه فایل");
    const bothDoc = makeDocx({
      fileId: "f-bot-both",
      fileUniqueId: "u-bot-both",
      fileName: "both.docx",
      fileSize: 3333,
    });
    await sendCustomerDocx(both.world, bothDoc);
    const bothRequest = await both.world.revisions.findActiveForOrder(both.order.id);
    expect(bothRequest).toMatchObject({
      status: "submitted",
      contentText: "متن همراه فایل",
      docxFileId: "f-bot-both",
      docxFileUniqueId: "u-bot-both",
      docxFileName: "both.docx",
      docxFileSize: 3333,
    });
  });

  it("replies in Persian and changes nothing for empty, too-long, or invalid .docx intake messages", async () => {
    const { world, order } = await botWorld("rev-bot-invalid");
    await startRevisionIntake(world, order.id);
    const requestsBefore = structuredClone(world.revisionsRepository.allRequests());
    const jobsBefore = world.scheduler.snapshot();

    const invalidInputs = [
      () => sendCustomerMessage(world, "   "),
      () => sendCustomerMessage(world, "ب".repeat(4097)),
      () =>
        sendCustomerDocx(
          world,
          makeDocx({ fileName: "notes.pdf", fileUniqueId: "u-invalid-pdf" }),
        ),
      () =>
        sendCustomerDocx(
          world,
          makeDocx({
            fileName: "empty.docx",
            fileUniqueId: "u-invalid-empty",
            fileSize: 0,
          }),
        ),
    ];
    for (const send of invalidInputs) {
      const mark = world.gateway.messages.length;
      await send();
      const reply = textOf(world.gateway.messages.slice(mark));
      expect(reply).toMatch(/[\u0600-\u06FF]/);
      expect(world.revisionsRepository.allRequests()).toEqual(requestsBefore);
      expect(world.scheduler.snapshot()).toEqual(jobsBefore);
    }

    const overMark = world.gateway.messages.length;
    await sendCustomerMessage(world, "ج".repeat(4097));
    expect(textOf(world.gateway.messages.slice(overMark))).toMatch(/docx/i);
  });

  it("shows fee status in the bot reply and Order actions for fee-required and free requests", async () => {
    const free = await botWorld("rev-bot-fee-free");
    await startRevisionIntake(free.world, free.order.id);
    let mark = free.world.gateway.messages.length;
    await sendCustomerMessage(free.world, "درخواست رایگان");
    const freeReply = textOf(free.world.gateway.messages.slice(mark));
    expect(freeReply).toMatch(/رایگان|بدون هزینه|هزینه ندارد/);
    const freeDetail = await openOrderDetail(free.world, free.order.id);
    expect(textOf(freeDetail)).toMatch(/رایگان|بدون هزینه|هزینه ندارد/);

    const paid = await botWorld(
      "rev-bot-fee-required",
      new Date(READY_TIME.getTime() + 30 * DAY_MS + 1),
    );
    await startRevisionIntake(paid.world, paid.order.id);
    mark = paid.world.gateway.messages.length;
    await sendCustomerMessage(paid.world, "درخواست هزینه‌دار");
    const paidReply = textOf(paid.world.gateway.messages.slice(mark));
    expect(paidReply).toMatch(/هزینه/);
    const paidDetail = await openOrderDetail(paid.world, paid.order.id);
    expect(textOf(paidDetail)).toMatch(/هزینه/);
  });

  it("keeps an existing Submitted request unchanged when an invalid document arrives during intake", async () => {
    const { world, order } = await botWorld("rev-bot-invalid-after-submit");
    await startRevisionIntake(world, order.id);
    await sendCustomerMessage(world, "متن ثابت");
    const request = await world.revisions.findActiveForOrder(order.id);
    const before = structuredClone(world.revisionsRepository.allRequests());
    const mark = world.gateway.messages.length;

    await sendCustomerDocx(
      world,
      makeDocx({ fileName: "wrong.txt", fileUniqueId: "u-wrong-after" }),
    );

    expect(textOf(world.gateway.messages.slice(mark))).toMatch(/[\u0600-\u06FF]/);
    expect(world.revisionsRepository.allRequests()).toEqual(before);
    expect((await world.revisions.get(request!.id)).contentText).toBe("متن ثابت");
    expect((await world.revisions.get(request!.id)).docxFileId).toBeNull();
  });
});
