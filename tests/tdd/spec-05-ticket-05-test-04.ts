import { describe, expect, it } from "vitest";
import {
  CONFIRM_TIME,
  DAY_MS,
  LATER,
  NOW,
  OUTSIDE_WINDOW,
  TURNAROUND_MS,
  WINDOW_END,
  confirmRevision,
  createDeliveredWorld,
  createDashboardWorld,
  deadlineJobsFor,
  getEntitlement,
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  makeRevisionWithStatus,
  makeStateOrder,
  READY_TIME,
  reloadRequest,
  revisionFeePaymentJobs,
  seedRevision,
  settleRevisionFee,
  snapshotWorld,
  submitRevision,
} from "./spec-05-ticket-05-harness";
import { revisionFeeInvoicesFor } from "./spec-05-ticket-02-harness";

async function expectDomainRejection(
  work: Promise<unknown>,
  expectedCode: string,
) {
  let caught: unknown;
  try {
    await work;
  } catch (error) {
    caught = error;
  }
  expect(caught, `expected rejection with code ${expectedCode}`).toBeTruthy();
  expect((caught as any).code).toBe(expectedCode);
  expect((caught as any).message).toMatch(/[\u0600-\u06FF]/);
}

describe("spec-05-ticket-05 fee-path confirmation", () => {
  it("switches a free-eligible submission to the fee path after the Revision Window ends, rejects REVISION_FEE_UNPAID with fee artifacts, and succeeds after payment", async () => {
    const { world, order } = await createDeliveredWorld("confirm-fee-expired");
    const request = await submitRevision(world, order.id);
    expect(request.feeRequired).toBe(false);
    const afterWindow = new Date(WINDOW_END.getTime() + 1);
    world.clock.set(afterWindow);

    await expectDomainRejection(
      confirmRevision(world, request.id),
      "REVISION_FEE_UNPAID",
    );

    const pending = await reloadRequest(world, request.id);
    expect(pending).toMatchObject({
      id: request.id,
      status: "submitted",
      feeRequired: true,
      chargeKind: null,
      confirmedAt: null,
      turnaroundDeadlineAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect((await getEntitlement(world, order.id))?.freeRevisionSpentAt).toBeNull();
    expect(deadlineJobsFor(world, request.id)).toEqual([]);

    const invoice = await world.payments.getInvoiceForTarget({
      orderId: order.id,
      purpose: "revision_fee",
      revisionRequestId: request.id,
    });
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: request.id,
      purpose: "revision_fee",
      amountStars: 100,
      payload: `os:invoice:${invoice?.id}`,
    });
    expect(revisionFeePaymentJobs(world, invoice as any).length).toBeGreaterThan(0);

    await settleRevisionFee(world, invoice as any);
    const applied = await world.payments.findApplied({
      orderId: order.id,
      purpose: "revision_fee",
      revisionRequestId: request.id,
    });
    expect(applied).toBeTruthy();
    expect((await reloadRequest(world, request.id))?.status).toBe("submitted");

    await confirmRevision(world, request.id);

    expect(await reloadRequest(world, request.id)).toMatchObject({
      id: request.id,
      status: "confirmed",
      feeRequired: true,
      chargeKind: "fee",
      confirmedAt: afterWindow,
      turnaroundDeadlineAt: new Date(afterWindow.getTime() + TURNAROUND_MS),
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(revisionFeeInvoicesFor(world, order.id)).toHaveLength(1);
    const jobs = deadlineJobsFor(world, request.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "revision.deadline_due",
      runAt: new Date(afterWindow.getTime() + TURNAROUND_MS),
      maxAttempts: 5,
      backoffMs: 60_000,
    });
  });

  it("confirms on the fee path with an applied unrefunded Revision Fee Payment and returns Order to In Revision", async () => {
    const order = makeStateOrder("delivered", {
      id: "confirm-fee-paid",
      readyAt: READY_TIME,
    });
    const world = createDashboardWorld({
      initialNow: OUTSIDE_WINDOW,
      orders: [order],
    });
    const request = await submitRevision(world, order.id, {
      text: "بازنگری با هزینه پرداخت",
    });
    expect(request.feeRequired).toBe(true);
    const invoice = makeRevisionFeeInvoice(order.id, request.id, {
      createdAt: OUTSIDE_WINDOW,
    });
    await world.paymentsRepository.insertInvoice(invoice);
    world.paymentsRepository.seedPayment(
      makeRevisionFeePayment(order.id, request.id, {
        appliedAt: OUTSIDE_WINDOW,
        paidAt: OUTSIDE_WINDOW,
        createdAt: OUTSIDE_WINDOW,
        refundedAt: null,
      }),
    );
    const attemptsBefore = world.gateway.createInvoiceLinkAttempts;

    await confirmRevision(world, request.id);

    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "confirmed",
      feeRequired: true,
      chargeKind: "fee",
      confirmedAt: OUTSIDE_WINDOW,
      turnaroundDeadlineAt: new Date(OUTSIDE_WINDOW.getTime() + TURNAROUND_MS),
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(world.gateway.createInvoiceLinkAttempts).toBe(attemptsBefore);
    expect(deadlineJobsFor(world, request.id)).toHaveLength(1);
  });

  it("rejects confirmation when the only Revision Fee Payment for the request is refunded, then accepts a fresh unrefunded payment", async () => {
    const { world, order } = await createDeliveredWorld(
      "confirm-fee-refunded",
      { initialNow: OUTSIDE_WINDOW },
    );
    const request = await submitRevision(world, order.id);
    expect(request.feeRequired).toBe(true);
    const invoice = makeRevisionFeeInvoice(order.id, request.id, {
      createdAt: OUTSIDE_WINDOW,
    });
    await world.paymentsRepository.insertInvoice(invoice);
    world.paymentsRepository.seedPayment(
      makeRevisionFeePayment(order.id, request.id, {
        id: "payment-refunded-fee",
        telegramPaymentChargeId: "tg-charge-refunded-fee",
        appliedAt: OUTSIDE_WINDOW,
        refundedAt: LATER,
        paidAt: OUTSIDE_WINDOW,
        createdAt: OUTSIDE_WINDOW,
      }),
    );
    const before = snapshotWorld(world);

    await expectDomainRejection(
      confirmRevision(world, request.id),
      "REVISION_FEE_UNPAID",
    );

    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "submitted",
      feeRequired: true,
      chargeKind: null,
      confirmedAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(deadlineJobsFor(world, request.id)).toEqual([]);
    expect(before.revisions).toBeTruthy();
    expect(await world.payments.findApplied({
      orderId: order.id,
      purpose: "revision_fee",
      revisionRequestId: request.id,
    })).toBeNull();
    expect(revisionFeeInvoicesFor(world, order.id)).toHaveLength(1);

    world.paymentsRepository.seedPayment(
      makeRevisionFeePayment(order.id, request.id, {
        id: "payment-fresh-fee",
        telegramPaymentChargeId: "tg-charge-fresh-fee",
        appliedAt: LATER,
        refundedAt: null,
        paidAt: LATER,
        createdAt: LATER,
      }),
    );
    world.clock.set(LATER);

    await confirmRevision(world, request.id);

    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "confirmed",
      feeRequired: true,
      chargeKind: "fee",
      confirmedAt: LATER,
      turnaroundDeadlineAt: new Date(LATER.getTime() + TURNAROUND_MS),
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(revisionFeeInvoicesFor(world, order.id)).toHaveLength(1);
    expect(deadlineJobsFor(world, request.id)).toHaveLength(1);
  });

  it("switches to the fee path when the Free Revision Entitlement was already spent before an in-window confirmation", async () => {
    const { world, order } = await createDeliveredWorld("confirm-entitlement-spent");
    const request = await submitRevision(world, order.id);
    expect(request.feeRequired).toBe(false);
    const previouslySpentAt = new Date(CONFIRM_TIME.getTime() - DAY_MS);
    world.revisionsRepository.seedEntitlement({
      orderId: order.id,
      freeRevisionSpentAt: previouslySpentAt,
      createdAt: NOW,
    });
    world.clock.set(CONFIRM_TIME);

    await expectDomainRejection(
      confirmRevision(world, request.id),
      "REVISION_FEE_UNPAID",
    );

    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "submitted",
      feeRequired: true,
      chargeKind: null,
      confirmedAt: null,
    });
    expect((await getEntitlement(world, order.id))?.freeRevisionSpentAt).toEqual(
      previouslySpentAt,
    );
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(deadlineJobsFor(world, request.id)).toEqual([]);
    const invoice = await world.payments.getInvoiceForTarget({
      orderId: order.id,
      purpose: "revision_fee",
      revisionRequestId: request.id,
    });
    expect(invoice).toBeTruthy();

    await settleRevisionFee(world, invoice as any);
    await confirmRevision(world, request.id);

    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "confirmed",
      feeRequired: true,
      chargeKind: "fee",
      confirmedAt: CONFIRM_TIME,
      turnaroundDeadlineAt: new Date(CONFIRM_TIME.getTime() + TURNAROUND_MS),
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(deadlineJobsFor(world, request.id)).toHaveLength(1);
  });
});
