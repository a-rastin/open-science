import { describe, expect, it } from "vitest";
import {
  NOW,
  OUTSIDE_WINDOW,
  createDeliveredBotWorld,
  dataSnapshot,
  findPayActionData,
  makeRevisionFeePayment,
  revisionFeeInvoicesFor,
  revisionFeePaymentMessages,
  seedRevision,
  sendCustomerCallback,
  sendCustomerMessage,
  startRevisionIntake,
  textOf,
} from "./spec-05-ticket-02-harness";

async function feePendingWorld(id: string) {
  const { world, order } = await createDeliveredBotWorld(id, OUTSIDE_WINDOW);
  await startRevisionIntake(world, order.id);
  const mark = world.gateway.messages.length;
  await sendCustomerMessage(world, "درخواست هزینه‌دار");
  const messages = world.gateway.messages.slice(mark);
  const payData = findPayActionData(messages);
  const request = await world.revisions.findActiveForOrder(order.id);
  const invoices = revisionFeeInvoicesFor(world, order.id);
  expect(invoices).toHaveLength(1);
  return { world, order, request: request!, invoice: invoices[0], payData };
}

describe("spec-05-ticket-02 stale pay actions", () => {
  for (const status of ["confirmed", "fulfilled", "withdrawn"] as const) {
    it(`replies in Persian with no side effects for a stale pay action on a ${status} request`, async () => {
      const setup = await feePendingWorld(`fee-stale-${status}`);
      seedRevision(setup.world, {
        ...setup.request,
        status,
        chargeKind: status === "withdrawn" ? null : "fee",
        confirmedAt: status === "withdrawn" ? null : NOW,
        fulfilledAt: status === "fulfilled" ? NOW : null,
        withdrawnAt: status === "withdrawn" ? NOW : null,
        turnaroundDeadlineAt:
          status === "withdrawn" ? null : new Date(NOW.getTime() + 4 * 24 * 60 * 60 * 1000),
        updatedAt: NOW,
      });
      const before = dataSnapshot(setup.world);
      const paymentMessagesBefore = revisionFeePaymentMessages(
        setup.world,
        setup.invoice,
      ).length;
      const mark = setup.world.gateway.messages.length;

      await sendCustomerCallback(setup.world, setup.payData);

      const reply = textOf(setup.world.gateway.messages.slice(mark));
      expect(reply).toMatch(/[\u0600-\u06FF]/);
      expect(reply).toMatch(/هزینه|بازنگری|وضعیت/);
      expect(dataSnapshot(setup.world)).toEqual(before);
      expect(
        revisionFeePaymentMessages(setup.world, setup.invoice),
      ).toHaveLength(paymentMessagesBefore);
    });
  }

  it("replies in Persian with no side effects for a stale pay action when the Submitted request no longer requires a fee", async () => {
    const setup = await feePendingWorld("fee-stale-not-required");
    seedRevision(setup.world, {
      ...setup.request,
      feeRequired: false,
      updatedAt: NOW,
    });
    const before = dataSnapshot(setup.world);
    const paymentMessagesBefore = revisionFeePaymentMessages(
      setup.world,
      setup.invoice,
    ).length;
    const mark = setup.world.gateway.messages.length;

    await sendCustomerCallback(setup.world, setup.payData);

    const reply = textOf(setup.world.gateway.messages.slice(mark));
    expect(reply).toMatch(/[\u0600-\u06FF]/);
    expect(reply).toMatch(/هزینه|بازنگری|رایگان|وضعیت/);
    expect(dataSnapshot(setup.world)).toEqual(before);
    expect(revisionFeePaymentMessages(setup.world, setup.invoice)).toHaveLength(
      paymentMessagesBefore,
    );
  });

  it("replies in Persian with no side effects for a stale pay action when an applied unrefunded Revision Fee Payment already exists", async () => {
    const setup = await feePendingWorld("fee-stale-already-paid");
    const payment = makeRevisionFeePayment(setup.order.id, setup.request.id);
    setup.world.paymentsRepository.seedPayment(payment);
    const before = dataSnapshot(setup.world);
    expect(
      await setup.world.payments.findApplied({
        orderId: setup.order.id,
        purpose: "revision_fee",
        revisionRequestId: setup.request.id,
      }),
    ).toEqual(payment);
    const paymentMessagesBefore = revisionFeePaymentMessages(
      setup.world,
      setup.invoice,
    ).length;
    const mark = setup.world.gateway.messages.length;

    await sendCustomerCallback(setup.world, setup.payData);

    const reply = textOf(setup.world.gateway.messages.slice(mark));
    expect(reply).toMatch(/[\u0600-\u06FF]/);
    expect(reply).toMatch(/پرداخت|هزینه|بازنگری|ثبت/);
    expect(dataSnapshot(setup.world)).toEqual(before);
    expect(revisionFeePaymentMessages(setup.world, setup.invoice)).toHaveLength(
      paymentMessagesBefore,
    );
    expect(await setup.world.payments.listForOrder(setup.order.id)).toEqual([
      payment,
    ]);
  });
});
