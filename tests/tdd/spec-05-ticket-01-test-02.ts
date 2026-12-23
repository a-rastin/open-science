
import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  NOW,
  READY_TIME,
  createWorld,
  entitlementUnspent,
  expectDomainCode,
  makeStateOrder,
  seedDeliverable,
  seedRevision,
} from "./spec-05-ticket-01-harness";

function deliveredOrder(id: string) {
  return makeStateOrder("delivered", {
    id,
    readyAt: READY_TIME,
    title: `سفارش ${id}`,
  });
}

describe("spec-05-ticket-01 revision submission guards and active-request slot", () => {
  const nonDeliveredStates = [
    "draft",
    "awaiting_acceptance",
    "in_progress",
    "awaiting_final_payment",
    "in_revision",
    "cancelled",
  ] as const;

  for (const state of nonDeliveredStates) {
    it(`rejects submission on a ${state} Order with INVALID_STATE_TRANSITION and no request`, async () => {
      const order = makeStateOrder(state, { id: `rev-submit-${state}` });
      const world = createWorld({ initialNow: NOW, orders: [order] });

      await expectDomainCode(
        world.revisions.submit(order.id, { text: "درخواست تغییر" }),
        "INVALID_STATE_TRANSITION",
      );

      expect(world.revisionsRepository.allRequests()).toEqual([]);
      expect(await world.revisions.findActiveForOrder(order.id)).toBeNull();
      expect(await world.orders.get(order.id)).toEqual(order);
    });
  }

  it("rejects a second request while a Submitted request is active with REVISION_ACTIVE_EXISTS", async () => {
    const order = deliveredOrder("rev-active-submitted");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
    const first = await world.revisions.submit(order.id, { text: "اول" });

    await expectDomainCode(
      world.revisions.submit(order.id, { text: "دوم" }),
      "REVISION_ACTIVE_EXISTS",
    );

    expect(world.revisionsRepository.allRequests()).toEqual([first]);
  });

  it("blocks a new request while a Confirmed request is active with REVISION_ACTIVE_EXISTS", async () => {
    const order = deliveredOrder("rev-active-confirmed");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
    const confirmed = seedRevision(
      world,
      {
        id: "rev-confirmed-existing",
        orderId: order.id,
        status: "confirmed",
        contentText: "تأییدشده",
        feeRequired: false,
        chargeKind: "free",
        confirmedAt: NOW,
        turnaroundDeadlineAt: new Date(NOW.getTime() + 4 * DAY_MS),
        createdAt: READY_TIME,
        updatedAt: NOW,
      },
    );

    await expectDomainCode(
      world.revisions.submit(order.id, { text: "درخواست دوم" }),
      "REVISION_ACTIVE_EXISTS",
    );

    expect(world.revisionsRepository.allRequests()).toEqual([confirmed]);
  });

  it("enforces the partial unique active-request rule under concurrent submissions", async () => {
    const order = deliveredOrder("rev-active-concurrent");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });

    const results = await Promise.allSettled([
      world.revisions.submit(order.id, { text: "هم‌زمان اول" }),
      world.revisions.submit(order.id, { text: "هم‌زمان دوم" }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "REVISION_ACTIVE_EXISTS",
    });
    const active = world.revisionsRepository
      .allRequests()
      .filter(
        (request: any) =>
          request.orderId === order.id &&
          (request.status === "submitted" || request.status === "confirmed"),
      );
    expect(active).toHaveLength(1);
  });

  it("withdraws a Submitted request, frees the active slot, and evaluates a later submission fresh", async () => {
    const order = deliveredOrder("rev-withdraw-reuse");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
    const first = await world.revisions.submit(order.id, { text: "درخواست اول" });
    expect(first.feeRequired).toBe(false);

    const withdrawn = await world.revisions.withdraw(first.id);
    expect(withdrawn).toMatchObject({
      id: first.id,
      status: "withdrawn",
      withdrawnAt: NOW,
      updatedAt: NOW,
    });
    expect(await world.revisions.findActiveForOrder(order.id)).toBeNull();
    expect(entitlementUnspent(world, order.id)).toBe(true);

    world.clock.set(new Date(READY_TIME.getTime() + 30 * DAY_MS + 1));
    const second = await world.revisions.submit(order.id, {
      text: "درخواست بیرون از پنجره",
    });
    expect(second.id).not.toBe(first.id);
    expect(second).toMatchObject({
      orderId: order.id,
      status: "submitted",
      feeRequired: true,
      withdrawnAt: null,
    });
    expect(entitlementUnspent(world, order.id)).toBe(true);
  });

  it("allows a new request after a Fulfilled request while evaluating fee eligibility fresh", async () => {
    const order = deliveredOrder("rev-fulfilled-reuse");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
    seedRevision(world, {
      id: "rev-fulfilled-old",
      orderId: order.id,
      status: "fulfilled",
      contentText: "درخواست انجام‌شده",
      docxUpdatedAt: null,
      feeRequired: false,
      chargeKind: "free",
      confirmedAt: new Date(READY_TIME.getTime() + DAY_MS),
      fulfilledAt: new Date(READY_TIME.getTime() + 2 * DAY_MS),
      turnaroundDeadlineAt: new Date(READY_TIME.getTime() + 5 * DAY_MS),
      createdAt: READY_TIME,
      updatedAt: new Date(READY_TIME.getTime() + 2 * DAY_MS),
    });

    const next = await world.revisions.submit(order.id, { text: "درخواست تازه" });

    expect(next).toMatchObject({
      orderId: order.id,
      status: "submitted",
      feeRequired: false,
    });
    expect(next.id).not.toBe("rev-fulfilled-old");
  });
});
