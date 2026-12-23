import { describe, expect, it } from "vitest";
import {
  AFTER_REVISION_DEADLINE,
  BEFORE_REVISION_DEADLINE,
  CONFIRM_TIME,
  ONE_MINUTE_MS,
  OVERDUE_MARKER,
  READY_TIME,
  REVISION_DEADLINE,
  loggedInWorld,
  makeRevisionWithStatus,
  makeStateOrder,
  renderRevisionDashboard,
  seedRevision,
} from "./spec-05-ticket-07-harness";

async function dashboardFor(
  id: string,
  now: Date,
  requestOverrides: Record<string, any> = {},
) {
  const order = makeStateOrder("in_revision", {
    id,
    readyAt: READY_TIME,
    title: `سفارش بازنگری ${id}`,
    deadlineAt: new Date("2026-12-31T09:00:00.000Z"),
    deadlineMissedAt: null,
  });
  const { world, login } = await loggedInWorld({
    initialNow: now,
    orders: [order],
  });
  const request = makeRevisionWithStatus(order.id, "confirmed", {
    id: `revision-${id}`,
    contentText: "درخواست بازنگری",
    feeRequired: false,
    chargeKind: "free",
    confirmedAt: CONFIRM_TIME,
    turnaroundDeadlineAt: REVISION_DEADLINE,
    createdAt: CONFIRM_TIME,
    updatedAt: CONFIRM_TIME,
    ...requestOverrides,
  });
  seedRevision(world, request);
  const rendered = await renderRevisionDashboard(
    world,
    login.rawSessionToken,
    order.id,
  );
  return { world, login, order, request, ...rendered };
}

describe("spec-05-ticket-07 revisions queue and Order detail overdue visibility", () => {
  it("derives overdue strictly after turnaround_deadline_at, keeping the exact deadline instant not overdue", async () => {
    const before = await dashboardFor(
      "t07-dashboard-before",
      BEFORE_REVISION_DEADLINE,
    );
    expect(before.queue.body).not.toMatch(OVERDUE_MARKER);
    expect(before.detail.body).not.toMatch(OVERDUE_MARKER);

    const exact = await dashboardFor("t07-dashboard-exact", REVISION_DEADLINE);
    expect(exact.queue.body).not.toMatch(OVERDUE_MARKER);
    expect(exact.detail.body).not.toMatch(OVERDUE_MARKER);

    const after = await dashboardFor(
      "t07-dashboard-after",
      AFTER_REVISION_DEADLINE,
    );
    expect(after.queue.body).toMatch(OVERDUE_MARKER);
    expect(after.detail.body).toMatch(OVERDUE_MARKER);
    expect(after.queue.body).toContain(`/manager/orders/${after.order.id}`);
    expect(after.queue.body).toContain("تأییدشده");
    expect(after.detail.body).toContain("تأییدشده");
  });

  it("shows a Confirmed request with a persisted deadline_missed_at marker as overdue in the queue and Order detail", async () => {
    const missed = new Date(REVISION_DEADLINE.getTime() - ONE_MINUTE_MS);

    const beforeDeadline = await dashboardFor(
      "t07-dashboard-persisted-early",
      CONFIRM_TIME,
      { deadlineMissedAt: missed },
    );
    expect(beforeDeadline.queue.body).toMatch(OVERDUE_MARKER);
    expect(beforeDeadline.detail.body).toMatch(OVERDUE_MARKER);

    const atDeadline = await dashboardFor(
      "t07-dashboard-persisted-exact",
      REVISION_DEADLINE,
      { deadlineMissedAt: missed },
    );
    expect(atDeadline.queue.body).toMatch(OVERDUE_MARKER);
    expect(atDeadline.detail.body).toMatch(OVERDUE_MARKER);
  });
});
