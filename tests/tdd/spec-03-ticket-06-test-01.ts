import { describe, expect, it } from "vitest";
import {
  AFTER_DEADLINE,
  BEFORE_DEADLINE,
  DEADLINE,
  createOrderingRuntime,
  makeStateOrder,
  markDeadlineMissed,
} from "./spec-03-ticket-06-harness";

const NOW = new Date("2026-06-15T12:00:00.000Z");
const INELIGIBLE_STATES = [
  "draft",
  "awaiting_acceptance",
  "delivered",
  "in_revision",
  "cancelled",
] as const;

function makeDeadlineOrder(state: string, overrides: Record<string, any> = {}) {
  return makeStateOrder(state, {
    id: `deadline-${state}`,
    deadlineAt: DEADLINE,
    deadlineMissedAt: null,
    ...overrides,
  });
}

describe("spec-03-ticket-06 Orders.markDeadlineMissed eligibility", () => {
  for (const state of ["in_progress", "awaiting_final_payment"] as const) {
    it(`records deadlineMissedAt at exactly the Deadline for a ${state} Order without changing state`, async () => {
      const order = makeDeadlineOrder(state, {
        id: `mark-at-${state}`,
        deadlineAt: DEADLINE,
      });
      const { orders, repository } = createOrderingRuntime({
        initialNow: DEADLINE,
        orders: [order],
      });

      await markDeadlineMissed(orders, order.id);

      const marked = await orders.get(order.id);
      expect(marked).toMatchObject({
        id: order.id,
        state,
        deadlineAt: DEADLINE,
        deadlineMissedAt: DEADLINE,
        acceptedAt: order.acceptedAt,
        title: order.title,
        cancelledAt: order.cancelledAt,
      });
      expect(repository.snapshot().get(order.id)).toEqual(marked);
      expect(await orders.findActiveForCustomer(order.customerPhone)).not.toBeNull();
    });

    it(`records deadlineMissedAt at the Clock time when called after the Deadline for a ${state} Order`, async () => {
      const order = makeDeadlineOrder(state, {
        id: `mark-after-${state}`,
        deadlineAt: DEADLINE,
      });
      const { orders, repository } = createOrderingRuntime({
        initialNow: AFTER_DEADLINE,
        orders: [order],
      });

      await markDeadlineMissed(orders, order.id);

      const marked = await orders.get(order.id);
      expect(marked?.state).toBe(state);
      expect(marked?.deadlineMissedAt).toEqual(AFTER_DEADLINE);
      expect(marked?.cancelledAt).toBeNull();
      expect(repository.snapshot().get(order.id)).toEqual(marked);
    });
  }

  it("is a no-op before the Deadline", async () => {
    const order = makeDeadlineOrder("in_progress", {
      id: "mark-before-deadline",
      deadlineAt: DEADLINE,
    });
    const { orders, repository } = createOrderingRuntime({
      initialNow: BEFORE_DEADLINE,
      orders: [order],
    });
    const before = repository.snapshot();

    await markDeadlineMissed(orders, order.id);

    expect(repository.snapshot()).toEqual(before);
    expect((await orders.get(order.id))?.deadlineMissedAt).toBeNull();
  });

  for (const state of INELIGIBLE_STATES) {
    it(`is a no-op for a ${state} Order even when the Deadline has passed`, async () => {
      const order = makeDeadlineOrder(state, {
        id: `mark-ineligible-${state}`,
        deadlineAt: DEADLINE,
        deadlineMissedAt: null,
      });
      const { orders, repository } = createOrderingRuntime({
        initialNow: NOW,
        orders: [order],
      });
      const before = repository.snapshot();

      await markDeadlineMissed(orders, order.id);

      expect(repository.snapshot()).toEqual(before);
      expect((await orders.get(order.id))?.deadlineMissedAt).toBeNull();
    });
  }

  it("is a no-op for an In Progress Order with no Deadline", async () => {
    const order = makeDeadlineOrder("in_progress", {
      id: "mark-no-deadline",
      deadlineAt: null,
    });
    const { orders, repository } = createOrderingRuntime({
      initialNow: NOW,
      orders: [order],
    });
    const before = repository.snapshot();

    await markDeadlineMissed(orders, order.id);

    expect(repository.snapshot()).toEqual(before);
    expect((await orders.get(order.id))?.deadlineMissedAt).toBeNull();
  });

  it("re-running after the Clock advances keeps the first missed marker and changes nothing", async () => {
    const order = makeDeadlineOrder("in_progress", {
      id: "mark-idempotent",
      deadlineAt: DEADLINE,
    });
    const { orders, repository, clock } = createOrderingRuntime({
      initialNow: DEADLINE,
      orders: [order],
    });

    await markDeadlineMissed(orders, order.id);
    const afterFirst = repository.snapshot();
    expect(afterFirst.get(order.id)?.deadlineMissedAt).toEqual(DEADLINE);

    clock.advanceMs(60 * 60 * 1000);
    await markDeadlineMissed(orders, order.id);
    await markDeadlineMissed(orders, order.id);

    expect(repository.snapshot()).toEqual(afterFirst);
    expect((await orders.get(order.id))?.deadlineMissedAt).toEqual(DEADLINE);
  });
});
