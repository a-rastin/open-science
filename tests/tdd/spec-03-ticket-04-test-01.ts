import { describe, expect, it } from "vitest";
import {
  ACCEPT_TIME,
  NORMAL_DEADLINE,
  RUSH_DEADLINE,
  createOrderingRuntime,
  makeAwaitingOrder,
  makeOrder,
} from "./spec-03-ticket-04-harness";

const OTHER_STATES = [
  "draft",
  "in_progress",
  "awaiting_final_payment",
  "delivered",
  "in_revision",
  "cancelled",
] as const;

function accept(orders: any, orderId: string) {
  return orders.accept(orderId);
}

describe("spec-03-ticket-04 Orders.accept", () => {
  it("accepts an Awaiting Acceptance Order, recording acceptedAt and a seven-day Deadline while moving to In Progress", async () => {
    const order = makeAwaitingOrder({ id: "order-normal", rush: false });
    const { orders, repository } = createOrderingRuntime({
      initialNow: ACCEPT_TIME,
      orders: [order],
    });

    const accepted = await accept(orders, order.id);

    expect(accepted).toMatchObject({
      id: order.id,
      state: "in_progress",
      acceptedAt: ACCEPT_TIME,
      deadlineAt: NORMAL_DEADLINE,
      updatedAt: ACCEPT_TIME,
    });
    expect(await orders.get(order.id)).toEqual(accepted);
    expect(repository.snapshot().get(order.id)).toEqual(accepted);
  });

  it("fixes a Rush Order Deadline at three whole 24-hour periods after acceptance", async () => {
    const order = makeAwaitingOrder({ id: "order-rush", rush: true });
    const { orders } = createOrderingRuntime({
      initialNow: ACCEPT_TIME,
      orders: [order],
    });

    const accepted = await accept(orders, order.id);

    expect(accepted.state).toBe("in_progress");
    expect(accepted.acceptedAt).toEqual(ACCEPT_TIME);
    expect(accepted.deadlineAt).toEqual(RUSH_DEADLINE);
  });

  it("rejects acceptance from every other state with INVALID_STATE_TRANSITION and no change", async () => {
    for (const state of OTHER_STATES) {
      const order = makeOrder({
        id: `order-${state}`,
        state,
        acceptedAt: state === "cancelled" ? null : new Date("2026-02-02T00:00:00.000Z"),
        deadlineAt: state === "cancelled" ? null : new Date("2026-02-09T00:00:00.000Z"),
        cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
      });
      const { orders, repository } = createOrderingRuntime({
        initialNow: ACCEPT_TIME,
        orders: [order],
      });
      const before = repository.snapshot();

      await expect(accept(orders, order.id)).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
      });

      expect(repository.snapshot()).toEqual(before);
    }
  });

  it("locks the Title after acceptance so later Title edits fail with TITLE_LOCKED", async () => {
    const order = makeAwaitingOrder({
      id: "order-title-lock",
      title: "عنوان پیش از پذیرش",
    });
    const { orders } = createOrderingRuntime({
      initialNow: ACCEPT_TIME,
      orders: [order],
    });

    await accept(orders, order.id);

    await expect(
      orders.updateTitle(order.id, "عنوان پس از پذیرش"),
    ).rejects.toMatchObject({ code: "TITLE_LOCKED" });
    expect((await orders.get(order.id))?.title).toBe("عنوان پیش از پذیرش");
  });

  it("stores the Deadline once and never recomputes it when the Clock advances or acceptance is retried", async () => {
    const order = makeAwaitingOrder({ id: "order-stored-once", rush: false });
    const { orders, clock } = createOrderingRuntime({
      initialNow: ACCEPT_TIME,
      orders: [order],
    });
    const accepted = await accept(orders, order.id);

    clock.advanceMs(10 * 24 * 60 * 60 * 1000);

    await expect(accept(orders, order.id)).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
    });
    const reloaded = await orders.get(order.id);
    expect(reloaded?.acceptedAt).toEqual(ACCEPT_TIME);
    expect(reloaded?.deadlineAt).toEqual(NORMAL_DEADLINE);
    expect(reloaded).toEqual(accepted);
  });

  it("allows only one of two concurrent acceptances and records a single acceptance", async () => {
    const order = makeAwaitingOrder({ id: "order-concurrent", rush: false });
    const { orders } = createOrderingRuntime({
      initialNow: ACCEPT_TIME,
      orders: [order],
    });

    const results = await Promise.allSettled([
      accept(orders, order.id),
      accept(orders, order.id),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ code: "INVALID_STATE_TRANSITION" });

    const reloaded = await orders.get(order.id);
    expect(reloaded?.state).toBe("in_progress");
    expect(reloaded?.acceptedAt).toEqual(ACCEPT_TIME);
    expect(reloaded?.deadlineAt).toEqual(NORMAL_DEADLINE);
  });
});
