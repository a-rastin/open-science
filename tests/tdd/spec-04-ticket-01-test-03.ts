import { describe, expect, it } from "vitest";
import { createOrderingRuntime } from "./spec-03-ticket-04-harness";
import {
  attachReadyDeliverable,
  makeStateOrder,
} from "./spec-04-ticket-01-harness";

const READY_AT = new Date("2026-06-15T12:30:00.000Z");
const NON_READY_STATES = [
  "draft",
  "awaiting_acceptance",
  "awaiting_final_payment",
  "delivered",
  "in_revision",
  "cancelled",
] as const;

describe("spec-04-ticket-01 Orders.attachReadyDeliverable guarded transition", () => {
  it("moves an In Progress Order to Awaiting Final Payment and records readyAt at the Clock time", async () => {
    const order = makeStateOrder("in_progress", {
      id: "ready-success",
      readyAt: null,
      deadlineAt: new Date("2026-06-20T09:00:00.000Z"),
    });
    const { orders, repository } = createOrderingRuntime({
      initialNow: READY_AT,
      orders: [order],
    });

    const updated = await attachReadyDeliverable(orders, order.id);

    expect(updated).toMatchObject({
      id: order.id,
      customerPhone: order.customerPhone,
      state: "awaiting_final_payment",
      readyAt: READY_AT,
      updatedAt: READY_AT,
      acceptedAt: order.acceptedAt,
      deadlineAt: order.deadlineAt,
      university: order.university,
      degree: order.degree,
      major: order.major,
      title: order.title,
      rush: order.rush,
      totalStars: order.totalStars,
      depositStars: order.depositStars,
      finalPaymentStars: order.finalPaymentStars,
      deadlineMissedAt: order.deadlineMissedAt,
      cancelledAt: null,
    });
    expect(await orders.get(order.id)).toEqual(updated);
    expect(repository.snapshot().get(order.id)).toEqual(updated);
    expect(await orders.findActiveForCustomer(order.customerPhone)).toMatchObject({
      id: order.id,
      state: "awaiting_final_payment",
    });
  });

  for (const state of NON_READY_STATES) {
    it(`rejects attachReadyDeliverable for a ${state} Order with INVALID_STATE_TRANSITION and no change`, async () => {
      const order = makeStateOrder(state, { id: `ready-reject-${state}` });
      const { orders, repository } = createOrderingRuntime({
        initialNow: READY_AT,
        orders: [order],
      });
      const before = repository.snapshot();

      await expect(attachReadyDeliverable(orders, order.id)).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
      });

      expect(repository.snapshot()).toEqual(before);
      expect(await orders.get(order.id)).toEqual(order);
    });
  }

  it("allows only one of two concurrent readiness transitions and records a single readyAt", async () => {
    const order = makeStateOrder("in_progress", {
      id: "ready-concurrent",
      readyAt: null,
    });
    const { orders, repository } = createOrderingRuntime({
      initialNow: READY_AT,
      orders: [order],
    });

    const results = await Promise.allSettled([
      attachReadyDeliverable(orders, order.id),
      attachReadyDeliverable(orders, order.id),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ code: "INVALID_STATE_TRANSITION" });

    const reloaded = await orders.get(order.id);
    expect(reloaded).toMatchObject({
      state: "awaiting_final_payment",
      readyAt: READY_AT,
      updatedAt: READY_AT,
    });
    expect(repository.snapshot().get(order.id)).toEqual(reloaded);
  });
});
