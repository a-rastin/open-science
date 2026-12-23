
import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  DAY_MS,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  createWorld,
  dataSnapshot,
  findButtonData,
  findOrderAction,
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

async function botWorld(id: string) {
  const order = deliveredOrder(id);
  const world = createWorld({ initialNow: NOW, orders: [order] });
  await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
  bindOrderCustomer(world, order);
  return { world, order };
}

async function startIntake(world: ReturnType<typeof createWorld>, orderId: string) {
  const data = await findOrderAction(world, orderId, "درخواست بازنگری");
  await sendCustomerCallback(world, data);
  return data;
}

describe("spec-05-ticket-01 stale intake messages and callbacks", () => {
  it("replies in Persian with no side effects for a stale درخواست بازنگری callback on a non-Delivered Order", async () => {
    const { world, order } = await botWorld("rev-stale-action-state");
    const actionData = await findOrderAction(world, order.id, "درخواست بازنگری");
    world.ordersRepository.seed({ ...order, state: "in_revision" });
    const before = dataSnapshot(world);
    const mark = world.gateway.messages.length;

    await sendCustomerCallback(world, actionData);

    const reply = textOf(world.gateway.messages.slice(mark));
    expect(reply).toMatch(/[\u0600-\u06FF]/);
    expect(dataSnapshot(world)).toEqual(before);
    expect((await world.conversations.get(CUSTOMER_CHAT))?.step ?? null).not.toBe(
      "revision_intake",
    );
  });

  it("replies in Persian with no side effects for a stale درخواست بازنگری callback while another request is active", async () => {
    const { world, order } = await botWorld("rev-stale-action-active");
    const actionData = await findOrderAction(world, order.id, "درخواست بازنگری");
    const active = seedRevision(world, {
      id: "rev-stale-existing",
      orderId: order.id,
      status: "submitted",
      contentText: "درخواست موجود",
      feeRequired: false,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const before = dataSnapshot(world);
    const mark = world.gateway.messages.length;

    await sendCustomerCallback(world, actionData);

    expect(textOf(world.gateway.messages.slice(mark))).toMatch(/[\u0600-\u06FF]/);
    expect(dataSnapshot(world)).toEqual(before);
    expect(world.revisionsRepository.allRequests()).toEqual([active]);
  });

  for (const status of ["confirmed", "fulfilled", "withdrawn"] as const) {
    it(`replies in Persian with no side effects for stale edit and withdraw callbacks on a ${status} request`, async () => {
      const { world, order } = await botWorld(`rev-stale-request-${status}`);
      await startIntake(world, order.id);
      await sendCustomerMessage(world, "درخواست قابل ویرایش");
      const request = await world.revisions.findActiveForOrder(order.id);
      const detail = await openOrderDetail(world, order.id);
      const editData = findButtonData(detail, "ویرایش درخواست بازنگری");
      const withdrawData = findButtonData(detail, "پس گرفتن درخواست");
      seedRevision(world, {
        ...request!,
        status,
        chargeKind: status === "withdrawn" ? null : "free",
        confirmedAt: status === "withdrawn" ? null : NOW,
        fulfilledAt: status === "fulfilled" ? NOW : null,
        withdrawnAt: status === "withdrawn" ? NOW : null,
        turnaroundDeadlineAt:
          status === "withdrawn" ? null : new Date(NOW.getTime() + 4 * DAY_MS),
        updatedAt: NOW,
      });
      const before = dataSnapshot(world);

      for (const data of [editData, withdrawData]) {
        const mark = world.gateway.messages.length;
        await sendCustomerCallback(world, data);
        expect(textOf(world.gateway.messages.slice(mark))).toMatch(/[\u0600-\u06FF]/);
        expect(dataSnapshot(world)).toEqual(before);
      }
    });
  }

  it("replies in Persian with no side effects for stale intake messages when the Order is no longer Delivered", async () => {
    const { world, order } = await botWorld("rev-stale-intake-order");
    await startIntake(world, order.id);
    world.ordersRepository.seed({ ...order, state: "cancelled", cancelledAt: NOW });
    const before = dataSnapshot(world);

    const textMark = world.gateway.messages.length;
    await sendCustomerMessage(world, "پیام دیرهنگام");
    expect(textOf(world.gateway.messages.slice(textMark))).toMatch(/[\u0600-\u06FF]/);
    expect(dataSnapshot(world)).toEqual(before);

    const docMark = world.gateway.messages.length;
    await sendCustomerDocx(
      world,
      makeDocx({ fileName: "late.docx", fileUniqueId: "u-late-docx" }),
    );
    expect(textOf(world.gateway.messages.slice(docMark))).toMatch(/[\u0600-\u06FF]/);
    expect(dataSnapshot(world)).toEqual(before);
    expect(world.revisionsRepository.allRequests()).toEqual([]);
  });

  it("replies in Persian with no side effects for stale intake messages when the request is no longer Submitted", async () => {
    const { world, order } = await botWorld("rev-stale-intake-request");
    await startIntake(world, order.id);
    await sendCustomerMessage(world, "درخواست اولیه");
    const request = await world.revisions.findActiveForOrder(order.id);
    seedRevision(world, {
      ...request!,
      status: "confirmed",
      chargeKind: "free",
      confirmedAt: NOW,
      turnaroundDeadlineAt: new Date(NOW.getTime() + 4 * DAY_MS),
      updatedAt: NOW,
    });
    const before = dataSnapshot(world);

    const mark = world.gateway.messages.length;
    await sendCustomerMessage(world, "پیام پس از تأیید");
    expect(textOf(world.gateway.messages.slice(mark))).toMatch(/[\u0600-\u06FF]/);
    expect(dataSnapshot(world)).toEqual(before);

    const docMark = world.gateway.messages.length;
    await sendCustomerDocx(
      world,
      makeDocx({ fileName: "late-after-confirm.docx", fileUniqueId: "u-late-after" }),
    );
    expect(textOf(world.gateway.messages.slice(docMark))).toMatch(/[\u0600-\u06FF]/);
    expect(dataSnapshot(world)).toEqual(before);
  });
});
