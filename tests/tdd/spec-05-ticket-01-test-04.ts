
import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  LATER,
  NOW,
  READY_TIME,
  createWorld,
  entitlementUnspent,
  makeStateOrder,
  seedDeliverable,
} from "./spec-05-ticket-01-harness";

const REVISION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function deliveredOrder(id: string) {
  return makeStateOrder("delivered", {
    id,
    readyAt: READY_TIME,
    title: `سفارش ${id}`,
  });
}

describe("spec-05-ticket-01 fee eligibility and Revision Window boundaries", () => {
  it("marks a submission inside the Revision Window free when the entitlement is unspent", async () => {
    const order = deliveredOrder("rev-fee-inside");
    const world = createWorld({
      initialNow: new Date(READY_TIME.getTime() + REVISION_WINDOW_MS - 1),
      orders: [order],
    });
    await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });

    const request = await world.revisions.submit(order.id, { text: "داخل پنجره" });

    expect(request.feeRequired).toBe(false);
    expect(entitlementUnspent(world, order.id)).toBe(true);
  });

  it("treats the exact Revision Window end instant as inside and one millisecond later as fee-required", async () => {
    const exactEnd = new Date(READY_TIME.getTime() + REVISION_WINDOW_MS);
    const orderFree = deliveredOrder("rev-window-exact");
    const worldFree = createWorld({ initialNow: exactEnd, orders: [orderFree] });
    await seedDeliverable(worldFree, orderFree.id, 1, { deliveredAt: READY_TIME });
    const freeRequest = await worldFree.revisions.submit(orderFree.id, { text: "لبه" });
    expect(freeRequest.feeRequired).toBe(false);

    const afterEnd = new Date(exactEnd.getTime() + 1);
    const orderPaid = deliveredOrder("rev-window-after");
    const worldPaid = createWorld({ initialNow: afterEnd, orders: [orderPaid] });
    await seedDeliverable(worldPaid, orderPaid.id, 1, { deliveredAt: READY_TIME });
    const paidRequest = await worldPaid.revisions.submit(orderPaid.id, { text: "پس از لبه" });
    expect(paidRequest.feeRequired).toBe(true);
    expect(entitlementUnspent(worldPaid, orderPaid.id)).toBe(true);
  });

  it("requires a fee inside the window when the Free Revision Entitlement is already spent", async () => {
    const order = deliveredOrder("rev-entitlement-spent");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
    world.revisionsRepository.seedEntitlement({
      orderId: order.id,
      freeRevisionSpentAt: new Date(READY_TIME.getTime() + DAY_MS),
      createdAt: READY_TIME,
    });

    const request = await world.revisions.submit(order.id, { text: "سهمیه مصرف‌شده" });

    expect(request.feeRequired).toBe(true);
    expect(world.revisionsRepository.entitlements.get(order.id).freeRevisionSpentAt).toEqual(
      new Date(READY_TIME.getTime() + DAY_MS),
    );
  });

  it("anchors the Revision Window to the earliest delivered Deliverable and never moves for later versions", async () => {
    const anchor = new Date("2026-06-14T09:00:00.000Z");
    const earlier = new Date(anchor.getTime() + 2 * DAY_MS);
    const later = new Date(anchor.getTime() + 5 * DAY_MS);
    const order = deliveredOrder("rev-window-anchor");
    const atEnd = new Date(anchor.getTime() + REVISION_WINDOW_MS);
    const world = createWorld({ initialNow: atEnd, orders: [order] });
    await seedDeliverable(world, order.id, 1, { deliveredAt: earlier });
    await seedDeliverable(world, order.id, 2, { deliveredAt: anchor });
    await seedDeliverable(world, order.id, 3, { deliveredAt: later });

    expect(await world.deliverables.firstDeliveredAt(order.id)).toEqual(anchor);
    const first = await world.revisions.submit(order.id, { text: "لبه پنجره" });
    expect(first.feeRequired).toBe(false);

    await world.revisions.withdraw(first.id);
    world.clock.set(new Date(atEnd.getTime() + 1));
    const second = await world.revisions.submit(order.id, { text: "یک میلی‌ثانیه بعد" });
    expect(second.feeRequired).toBe(true);
  });

  it("requires a fee when the Order has no delivered Deliverable to anchor the window", async () => {
    const order = deliveredOrder("rev-no-deliverable");
    const world = createWorld({ initialNow: NOW, orders: [order] });

    const request = await world.revisions.submit(order.id, { text: "بدون بستهٔ تحویل" });

    expect(request.feeRequired).toBe(true);
  });

  it("never spends the entitlement at submission, edit, or withdrawal", async () => {
    const order = deliveredOrder("rev-entitlement-untouched");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });

    const request = await world.revisions.submit(order.id, { text: "اول" });
    expect(request.feeRequired).toBe(false);
    expect(entitlementUnspent(world, order.id)).toBe(true);

    world.clock.set(LATER);
    await world.revisions.updateContent(request.id, { text: "ویرایش" });
    expect(entitlementUnspent(world, order.id)).toBe(true);

    await world.revisions.withdraw(request.id);
    expect(entitlementUnspent(world, order.id)).toBe(true);

    const next = await world.revisions.submit(order.id, { text: "درخواست بعدی" });
    expect(next.feeRequired).toBe(false);
    expect(entitlementUnspent(world, order.id)).toBe(true);
  });
});
