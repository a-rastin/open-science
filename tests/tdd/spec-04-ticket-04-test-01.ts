import { afterEach, describe, expect, it } from "vitest";
import {
  NOW,
  cleanupCreatedTempDirs,
  createWorld,
  expectDomainCode,
  makeStateOrder,
  recordFinalPayment,
} from "./spec-04-ticket-04-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-04 Orders.recordFinalPayment guarded transition", () => {
  it("moves an Awaiting Final Payment Order to Delivered and updates updatedAt", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "order-final-guard-ok",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });

    const updated = await recordFinalPayment(world.orders, order.id);

    const expected = { ...order, state: "delivered", updatedAt: NOW };
    expect(updated).toEqual(expected);
    expect(await world.orders.get(order.id)).toEqual(expected);
  });

  const illegalStates = [
    "draft",
    "awaiting_acceptance",
    "in_progress",
    "delivered",
    "in_revision",
    "cancelled",
  ] as const;

  for (const state of illegalStates) {
    it(`rejects a Final Payment transition from ${state} with INVALID_STATE_TRANSITION and no side effects`, async () => {
      const order = makeStateOrder(state, {
        id: `order-final-guard-${state}`,
      });
      const world = createWorld({ initialNow: NOW, orders: [order] });
      const before = world.ordersRepository.snapshot();

      await expectDomainCode(
        recordFinalPayment(world.orders, order.id),
        "INVALID_STATE_TRANSITION",
      );

      expect(world.ordersRepository.snapshot()).toEqual(before);
    });
  }

  it("rejects with INVALID_STATE_TRANSITION when the guarded update loses the state race", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "order-final-guard-race",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    world.ordersRepository.updateIfState = async () => false;
    const before = world.ordersRepository.snapshot();

    await expectDomainCode(
      recordFinalPayment(world.orders, order.id),
      "INVALID_STATE_TRANSITION",
    );

    expect(world.ordersRepository.snapshot()).toEqual(before);
  });
});
