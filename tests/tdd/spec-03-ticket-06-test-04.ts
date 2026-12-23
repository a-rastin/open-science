import { describe, expect, it } from "vitest";
import {
  AFTER_DEADLINE,
  BEFORE_DEADLINE,
  DEADLINE,
  createWorld,
  getOrderDetail,
  getOrdersPage,
  handleDeadlineDue,
  loggedInWorld,
  loginViaHttp,
  makePayment,
  makeStateOrder,
} from "./spec-03-ticket-06-harness";

function deadlineOrder(state: string, overrides: Record<string, any> = {}) {
  return makeStateOrder(state, {
    id: `dashboard-${state}`,
    deadlineAt: DEADLINE,
    deadlineMissedAt: null,
    ...overrides,
  });
}

async function renderListAndDetail(order: any, now: Date) {
  const { world, login } = await loggedInWorld({ initialNow: now, orders: [order] });
  const list = await getOrdersPage(world, login.rawSessionToken);
  const detail = await getOrderDetail(world, login.rawSessionToken, order.id);
  expect(list.statusCode).toBe(200);
  expect(detail.statusCode).toBe(200);
  return { list, detail };
}

describe("spec-03-ticket-06 dashboard overdue visibility", () => {
  it("derives overdue state from the Clock only strictly after the Deadline for eligible states", async () => {
    const justBefore = await renderListAndDetail(deadlineOrder("in_progress"), BEFORE_DEADLINE);
    expect(justBefore.list.body).not.toContain("مهلت گذشته");
    expect(justBefore.detail.body).not.toContain("مهلت گذشته");

    const exactlyAt = await renderListAndDetail(deadlineOrder("in_progress"), DEADLINE);
    expect(exactlyAt.list.body).not.toContain("مهلت گذشته");
    expect(exactlyAt.detail.body).not.toContain("مهلت گذشته");

    for (const state of ["in_progress", "awaiting_final_payment"] as const) {
      const justAfter = await renderListAndDetail(
        deadlineOrder(state, { id: `dashboard-derived-${state}` }),
        AFTER_DEADLINE,
      );
      expect(justAfter.list.body).toContain("مهلت گذشته");
      expect(justAfter.detail.body).toContain("مهلت گذشته");
    }

    for (const state of ["delivered", "in_revision", "cancelled"] as const) {
      const rendered = await renderListAndDetail(
        deadlineOrder(state, {
          id: `dashboard-ineligible-${state}`,
          cancelledAt: state === "cancelled" ? new Date("2026-06-14T09:00:00.000Z") : null,
        }),
        new Date(DEADLINE.getTime() + 24 * 60 * 60 * 1000),
      );
      expect(rendered.list.body).not.toContain("مهلت گذشته");
      expect(rendered.detail.body).not.toContain("مهلت گذشته");
    }
  });

  it("shows the missed-Deadline marker after the due handler runs at the Deadline, not before", async () => {
    const order = deadlineOrder("in_progress", { id: "dashboard-handler-boundary" });
    const world = createWorld({ initialNow: BEFORE_DEADLINE, orders: [order] });
    const login = await loginViaHttp(world);

    await handleDeadlineDue(world.operations, order.id);
    expect((await world.orders.get(order.id))?.deadlineMissedAt).toBeNull();

    world.clock.set(DEADLINE);
    const beforeHandlerList = await getOrdersPage(world, login.rawSessionToken);
    const beforeHandlerDetail = await getOrderDetail(world, login.rawSessionToken, order.id);
    expect(beforeHandlerList.body).not.toContain("مهلت گذشته");
    expect(beforeHandlerDetail.body).not.toContain("مهلت گذشته");

    await handleDeadlineDue(world.operations, order.id);

    expect((await world.orders.get(order.id))?.deadlineMissedAt).toEqual(DEADLINE);
    const afterHandlerList = await getOrdersPage(world, login.rawSessionToken);
    const afterHandlerDetail = await getOrderDetail(world, login.rawSessionToken, order.id);
    expect(afterHandlerList.body).toContain("مهلت گذشته");
    expect(afterHandlerDetail.body).toContain("مهلت گذشته");
  });

  it("shows a persisted missed marker after the Order is cancelled without auto-cancel, refund, or notification", async () => {
    const order = deadlineOrder("in_progress", { id: "dashboard-missed-cancelled" });
    const payment = makePayment({
      id: "dashboard-deposit",
      orderId: order.id,
      purpose: "deposit",
      appliedAt: new Date("2026-06-01T09:00:00.000Z"),
      refundedAt: null,
    });
    const { world, login } = await loggedInWorld({
      initialNow: DEADLINE,
      orders: [order],
      payments: [payment],
    });
    const paymentsBefore = world.paymentsRepository.snapshot();
    const messagesBefore = structuredClone(world.gateway.messages);

    await handleDeadlineDue(world.operations, order.id);

    expect(await world.orders.get(order.id)).toMatchObject({
      state: "in_progress",
      deadlineMissedAt: DEADLINE,
      cancelledAt: null,
    });
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(world.gateway.messages).toEqual(messagesBefore);
    expect(world.gateway.refundCalls).toEqual([]);

    await (world.operations as any).cancelOrder(order.id);
    expect(await world.orders.get(order.id)).toMatchObject({
      state: "cancelled",
      deadlineMissedAt: DEADLINE,
    });

    const list = await getOrdersPage(world, login.rawSessionToken);
    const detail = await getOrderDetail(world, login.rawSessionToken, order.id);
    expect(list.body).toContain("مهلت گذشته");
    expect(detail.body).toContain("مهلت گذشته");
  });

  for (const state of ["delivered", "in_revision"] as const) {
    it(`keeps a recorded missed marker visible for a ${state} Order in list and detail`, async () => {
      const missed = new Date("2026-06-10T09:00:00.000Z");
      const order = deadlineOrder(state, {
        id: `dashboard-missed-${state}`,
        deadlineMissedAt: missed,
      });
      const rendered = await renderListAndDetail(
        order,
        new Date(DEADLINE.getTime() + 24 * 60 * 60 * 1000),
      );
      expect(rendered.list.body).toContain("مهلت گذشته");
      expect(rendered.detail.body).toContain("مهلت گذشته");
    });
  }
});
