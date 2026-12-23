import { describe, expect, it } from "vitest";
import {
  getOrderDetail,
  getOrdersPage,
  loggedInWorld,
  makeOrder,
} from "./spec-03-ticket-03-harness";

const PHONE = "+989121234567";
const DEADLINE = new Date("2026-06-20T09:00:00.000Z");

function overdueOrder(overrides: Record<string, any> = {}) {
  return makeOrder({
    id: "order-overdue-case",
    customerPhone: PHONE,
    state: "in_progress",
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

describe("spec-03-ticket-03 overdue marker derivation", () => {
  it("shows no overdue marker just before and exactly at the Deadline", async () => {
    const justBefore = await renderListAndDetail(
      overdueOrder(),
      new Date(DEADLINE.getTime() - 1),
    );
    expect(justBefore.list.body).not.toContain("مهلت گذشته");
    expect(justBefore.detail.body).not.toContain("مهلت گذشته");

    const exactlyAt = await renderListAndDetail(overdueOrder(), new Date(DEADLINE.getTime()));
    expect(exactlyAt.list.body).not.toContain("مهلت گذشته");
    expect(exactlyAt.detail.body).not.toContain("مهلت گذشته");
  });

  it("shows the overdue marker just after the Deadline for In Progress and Awaiting Final Payment Orders", async () => {
    const inProgress = await renderListAndDetail(
      overdueOrder({ state: "in_progress" }),
      new Date(DEADLINE.getTime() + 1),
    );
    expect(inProgress.list.body).toContain("مهلت گذشته");
    expect(inProgress.detail.body).toContain("مهلت گذشته");

    const awaitingFinalPayment = await renderListAndDetail(
      overdueOrder({ state: "awaiting_final_payment" }),
      new Date(DEADLINE.getTime() + 1),
    );
    expect(awaitingFinalPayment.list.body).toContain("مهلت گذشته");
    expect(awaitingFinalPayment.detail.body).toContain("مهلت گذشته");
  });

  for (const state of ["delivered", "in_revision", "cancelled"]) {
    it(`never derives the overdue marker from current time for ${state} Orders`, async () => {
      const rendered = await renderListAndDetail(
        overdueOrder({
          state,
          deadlineMissedAt: null,
          cancelledAt: state === "cancelled" ? new Date("2026-06-18T09:00:00.000Z") : null,
        }),
        new Date(DEADLINE.getTime() + 86_400_000),
      );
      expect(rendered.list.body).not.toContain("مهلت گذشته");
      expect(rendered.detail.body).not.toContain("مهلت گذشته");
    });
  }

  it("shows the overdue marker when a missed-Deadline marker is recorded, even before the Deadline or after delivery", async () => {
    const missed = new Date("2026-06-16T09:00:00.000Z");

    const early = await renderListAndDetail(
      overdueOrder({ state: "in_progress", deadlineMissedAt: missed }),
      new Date(DEADLINE.getTime() - 86_400_000),
    );
    expect(early.list.body).toContain("مهلت گذشته");
    expect(early.detail.body).toContain("مهلت گذشته");

    const delivered = await renderListAndDetail(
      overdueOrder({ state: "delivered", deadlineMissedAt: missed }),
      new Date("2026-06-21T09:00:00.000Z"),
    );
    expect(delivered.list.body).toContain("مهلت گذشته");
    expect(delivered.detail.body).toContain("مهلت گذشته");
  });
});
