import { describe, expect, it } from "vitest";
import { createOrderingRuntime } from "./spec-03-ticket-04-harness";
import {
  ALL_STATES,
  CUSTOMER_PHONE,
  MANAGER_STATES,
  NOW,
  makeStateOrder,
} from "./spec-03-ticket-05-harness";

const CUSTOMER_ALLOWED = ["draft"] as const;

function cancel(orders: any, orderId: string, actor: "customer" | "manager") {
  return orders.cancel(orderId, actor);
}

describe("spec-03-ticket-05 Orders.cancel actor-state matrix", () => {
  for (const actor of ["customer", "manager"] as const) {
    const allowed: readonly string[] =
      actor === "customer" ? CUSTOMER_ALLOWED : MANAGER_STATES;

    for (const state of ALL_STATES) {
      if (allowed.includes(state)) {
        it(`allows ${actor} cancellation of a ${state} Order, records cancelledAt, frees the Active Order slot, and allows a new Draft`, async () => {
          const order = makeStateOrder(state, { id: `cancel-${actor}-${state}` });
          const { orders, repository } = createOrderingRuntime({
            initialNow: NOW,
            orders: [order],
          });

          const cancelled = await cancel(orders, order.id, actor);

          expect(cancelled).toMatchObject({
            id: order.id,
            customerPhone: CUSTOMER_PHONE,
            state: "cancelled",
            cancelledAt: NOW,
            updatedAt: NOW,
            university: order.university,
            degree: order.degree,
            major: order.major,
            title: order.title,
            rush: order.rush,
            totalStars: order.totalStars,
            depositStars: order.depositStars,
            finalPaymentStars: order.finalPaymentStars,
          });
          expect(await orders.get(order.id)).toEqual(cancelled);
          expect(repository.snapshot().get(order.id)).toEqual(cancelled);
          expect(await orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();

          const nextDraft = await orders.createDraft(CUSTOMER_PHONE);
          expect(nextDraft.state).toBe("draft");
          expect(nextDraft.id).not.toBe(order.id);
          expect(await orders.findActiveForCustomer(CUSTOMER_PHONE)).toMatchObject({
            id: nextDraft.id,
            state: "draft",
          });
        });
      } else {
        it(`rejects ${actor} cancellation of a ${state} Order with INVALID_STATE_TRANSITION and no change`, async () => {
          const order = makeStateOrder(state, { id: `reject-${actor}-${state}` });
          const { orders, repository } = createOrderingRuntime({
            initialNow: NOW,
            orders: [order],
          });
          const before = repository.snapshot();
          const beforeActive = await orders.findActiveForCustomer(CUSTOMER_PHONE);

          await expect(cancel(orders, order.id, actor)).rejects.toMatchObject({
            code: "INVALID_STATE_TRANSITION",
          });

          expect(repository.snapshot()).toEqual(before);
          expect(await orders.get(order.id)).toEqual(order);
          expect(await orders.findActiveForCustomer(CUSTOMER_PHONE)).toEqual(
            beforeActive,
          );
        });
      }
    }
  }
});

describe("spec-03-ticket-05 Orders.cancel guarded transitions", () => {
  it("allows only one of two concurrent Manager cancellations and records a single cancelledAt", async () => {
    const order = makeStateOrder("in_progress", { id: "cancel-concurrent-manager" });
    const { orders, repository } = createOrderingRuntime({
      initialNow: NOW,
      orders: [order],
    });

    const results = await Promise.allSettled([
      cancel(orders, order.id, "manager"),
      cancel(orders, order.id, "manager"),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ code: "INVALID_STATE_TRANSITION" });

    const reloaded = await orders.get(order.id);
    expect(reloaded).toMatchObject({
      state: "cancelled",
      cancelledAt: NOW,
      updatedAt: NOW,
    });
    expect(repository.snapshot().get(order.id)).toEqual(reloaded);
  });

  it("rejects a repeated Manager cancellation after the Clock advances without changing cancelledAt", async () => {
    const order = makeStateOrder("awaiting_acceptance", {
      id: "cancel-repeat-manager",
    });
    const { orders, clock, repository } = createOrderingRuntime({
      initialNow: NOW,
      orders: [order],
    });

    await cancel(orders, order.id, "manager");
    const afterFirst = repository.snapshot();
    clock.advanceMs(60 * 60 * 1000);

    await expect(cancel(orders, order.id, "manager")).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
    });

    expect(repository.snapshot()).toEqual(afterFirst);
    expect((await orders.get(order.id))?.cancelledAt).toEqual(NOW);
  });
});
