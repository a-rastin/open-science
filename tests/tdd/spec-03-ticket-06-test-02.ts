import { describe, expect, it } from "vitest";
import {
  ACCEPT_TIME,
  AFTER_DEADLINE,
  BEFORE_DEADLINE,
  DEADLINE,
  NORMAL_DEADLINE,
  createWorld,
  handleDeadlineDue,
  makeAwaitingOrder,
  makePayment,
  makeStateOrder,
  runDueJobs,
} from "./spec-03-ticket-06-harness";

describe("spec-03-ticket-06 order.deadline_due handler", () => {
  it("records the missed marker without changing state, Payments, jobs, or notifying the Customer", async () => {
    const order = makeStateOrder("in_progress", {
      id: "handler-missed",
      deadlineAt: DEADLINE,
      deadlineMissedAt: null,
    });
    const payment = makePayment({
      id: "handler-deposit-payment",
      orderId: order.id,
      purpose: "deposit",
      appliedAt: ACCEPT_TIME,
      refundedAt: null,
    });
    const world = createWorld({
      initialNow: AFTER_DEADLINE,
      orders: [order],
      payments: [payment],
    });
    const paymentsBefore = world.paymentsRepository.snapshot();
    const jobsBefore = world.scheduler.snapshot();
    const messagesBefore = structuredClone(world.gateway.messages);

    await handleDeadlineDue(world.operations, order.id);

    const marked = await world.orders.get(order.id);
    expect(marked).toMatchObject({
      id: order.id,
      state: "in_progress",
      deadlineAt: DEADLINE,
      deadlineMissedAt: AFTER_DEADLINE,
      cancelledAt: null,
    });
    expect(world.ordersRepository.snapshot().get(order.id)).toEqual(marked);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(world.scheduler.snapshot()).toEqual(jobsBefore);
    expect(world.scheduler.scheduleCalls).toBe(0);
    expect(world.gateway.messages).toEqual(messagesBefore);
    expect(world.gateway.refundCalls).toEqual([]);
  });

  it("is a no-op when the handler runs before the Deadline or after the Order left eligible states", async () => {
    const futureOrder = makeStateOrder("in_progress", {
      id: "handler-future",
      deadlineAt: DEADLINE,
      deadlineMissedAt: null,
    });
    const futureWorld = createWorld({
      initialNow: BEFORE_DEADLINE,
      orders: [futureOrder],
    });
    const futureBefore = futureWorld.ordersRepository.snapshot();

    await handleDeadlineDue(futureWorld.operations, futureOrder.id);
    expect(futureWorld.ordersRepository.snapshot()).toEqual(futureBefore);
    expect((await futureWorld.orders.get(futureOrder.id))?.deadlineMissedAt).toBeNull();

    for (const state of [
      "draft",
      "awaiting_acceptance",
      "delivered",
      "in_revision",
      "cancelled",
    ] as const) {
      const order = makeStateOrder(state, {
        id: `handler-ineligible-${state}`,
        deadlineAt: DEADLINE,
        deadlineMissedAt: null,
      });
      const world = createWorld({
        initialNow: AFTER_DEADLINE,
        orders: [order],
      });
      const before = world.ordersRepository.snapshot();
      const jobsBefore = world.scheduler.snapshot();

      await handleDeadlineDue(world.operations, order.id);

      expect(world.ordersRepository.snapshot()).toEqual(before);
      expect(world.scheduler.snapshot()).toEqual(jobsBefore);
      expect((await world.orders.get(order.id))?.deadlineMissedAt).toBeNull();
    }
  });

  it("re-reading and re-running the handler keeps one missed marker and changes nothing else", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "handler-idempotent",
      deadlineAt: DEADLINE,
      deadlineMissedAt: null,
    });
    const world = createWorld({
      initialNow: DEADLINE,
      orders: [order],
    });

    await handleDeadlineDue(world.operations, order.id);
    const ordersAfterFirst = world.ordersRepository.snapshot();
    expect((await world.orders.get(order.id))?.deadlineMissedAt).toEqual(DEADLINE);

    world.clock.advanceMs(10 * 60 * 1000);
    await handleDeadlineDue(world.operations, order.id);

    expect(world.ordersRepository.snapshot()).toEqual(ordersAfterFirst);
    expect((await world.orders.get(order.id))?.deadlineMissedAt).toEqual(DEADLINE);
    expect(world.scheduler.scheduleCalls).toBe(0);
    expect(world.gateway.messages).toEqual([]);
    expect(world.gateway.refundCalls).toEqual([]);
  });

  it("re-reads the Order when a scheduled Deadline job runs after the Order was cancelled", async () => {
    const order = makeAwaitingOrder({
      id: "handler-scheduled-then-cancelled",
      rush: false,
      deadlineMissedAt: null,
    });
    const world = createWorld({ initialNow: ACCEPT_TIME, orders: [order] });

    await (world.operations as any).acceptOrder(order.id);
    await (world.operations as any).cancelOrder(order.id);
    const jobsBeforeRun = world.scheduler.snapshot();
    expect(jobsBeforeRun).toHaveLength(1);

    world.clock.set(NORMAL_DEADLINE);
    const ran = await runDueJobs(world, NORMAL_DEADLINE);

    expect(ran).toBe(1);
    const reloaded = await world.orders.get(order.id);
    expect(reloaded).toMatchObject({
      state: "cancelled",
      deadlineMissedAt: null,
    });
    expect(world.scheduler.jobs[0].status).toBe("done");
    expect(world.scheduler.jobs[0].attempts).toBe(1);
    expect(world.gateway.messages).toEqual([]);
    expect(world.gateway.refundCalls).toEqual([]);
  });
});
