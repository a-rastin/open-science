import { describe, expect, it } from "vitest";
import {
  LATER,
  OUTSIDE_WINDOW,
  createRevisionFeeWorld,
  customerReplyTextSince,
  dataSnapshot,
  expectPersianFeeReply,
  hasPaymentAnomaly,
  makeRevisionFeePayment,
  revisionFeePayments,
  runDueJobs,
  sendSuccessfulPayment,
  successfulPaymentUpdate,
} from "./spec-05-ticket-04-harness";

describe("spec-05-ticket-04 withdrawal after payment and refunded fee exclusion", () => {
  it("withdrawing a paid request leaves the Revision Fee Payment recorded and unrefunded, and replaying the charge changes nothing", async () => {
    const { world, order, request, invoice } = await createRevisionFeeWorld(
      "revision-fee-withdraw-after-payment",
    );
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-revision-fee-withdrawn",
      updateId: 1,
    });
    await runDueJobs(world);

    const paid = await revisionFeePayments(world, order.id);
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({
      orderId: order.id,
      revisionRequestId: request.id,
      purpose: "revision_fee",
      amountStars: 100,
      telegramPaymentChargeId: "tg-revision-fee-withdrawn",
      paidAt: OUTSIDE_WINDOW,
      appliedAt: OUTSIDE_WINDOW,
      refundedAt: null,
    });

    world.clock.set(LATER);
    const withdrawn = await world.revisions.withdraw(request.id);
    expect(withdrawn).toMatchObject({
      id: request.id,
      status: "withdrawn",
      withdrawnAt: LATER,
    });
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "withdrawn",
      withdrawnAt: LATER,
    });
    expect(await revisionFeePayments(world, order.id)).toEqual(paid);
    expect(paid[0].refundedAt).toBeNull();
    expect(world.gateway.refundCalls).toHaveLength(0);
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request.id,
      }),
    ).toEqual(paid[0]);

    const beforeReplay = dataSnapshot(world);
    const messagesBefore = structuredClone(world.gateway.messages);
    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: 100,
        currency: "XTR",
        chargeId: "tg-revision-fee-withdrawn",
        updateId: 2,
      }),
    );
    await runDueJobs(world);

    expect(await revisionFeePayments(world, order.id)).toEqual(paid);
    expect(dataSnapshot(world)).toEqual(beforeReplay);
    expect(world.gateway.messages).toEqual(messagesBefore);
  });

  it("excludes a refunded Revision Fee Payment from applied unrefunded checks and applies a new payment afterwards", async () => {
    const worldId = "revision-fee-refunded";
    const refunded = makeRevisionFeePayment(worldId, `revision-${worldId}`, {
      id: "refunded-revision-fee",
      telegramPaymentChargeId: "tg-refunded-revision-fee",
      appliedAt: OUTSIDE_WINDOW,
      refundedAt: OUTSIDE_WINDOW,
    });
    const { world, order, request, invoice } = await createRevisionFeeWorld(
      worldId,
      { payments: [refunded] },
    );
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request.id,
      }),
    ).toBeNull();

    const beforeReplay = dataSnapshot(world);
    const messagesBefore = structuredClone(world.gateway.messages);
    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: 100,
        currency: "XTR",
        chargeId: "tg-refunded-revision-fee",
        providerChargeId: refunded.providerPaymentChargeId,
        updateId: 1,
      }),
    );
    await runDueJobs(world);
    expect(dataSnapshot(world)).toEqual(beforeReplay);
    expect(world.gateway.messages).toEqual(messagesBefore);

    const mark = world.gateway.messages.length;
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-after-refund-revision-fee",
      updateId: 2,
    });

    const payments = await revisionFeePayments(world, order.id);
    expect(payments).toHaveLength(2);
    expect(payments.find((payment: any) => payment.id === refunded.id)).toEqual(
      refunded,
    );
    const replacement = payments.find(
      (payment: any) =>
        payment.telegramPaymentChargeId === "tg-after-refund-revision-fee",
    );
    expect(replacement).toMatchObject({
      orderId: order.id,
      revisionRequestId: request.id,
      purpose: "revision_fee",
      amountStars: 100,
      paidAt: OUTSIDE_WINDOW,
      appliedAt: OUTSIDE_WINDOW,
      refundedAt: null,
    });
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request.id,
      }),
    ).toEqual(replacement);

    const reply = await customerReplyTextSince(world, mark);
    expectPersianFeeReply(reply);
    expect(hasPaymentAnomaly(world)).toBe(false);
  });
});
