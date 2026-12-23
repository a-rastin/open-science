import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  OUTSIDE_WINDOW,
  createRevisionFeeWorld,
  customerReplyTextSince,
  expectPersianFeeReply,
  hasPaymentAnomaly,
  revisionFeePayments,
  sendSuccessfulPayment,
} from "./spec-05-ticket-04-harness";

describe("spec-05-ticket-04 valid Revision Fee settlement", () => {
  it("records an applied revision_fee Payment for a Submitted fee-required request and replies in Persian that the fee is recorded and awaits Manager confirmation", async () => {
    const { world, order, request, invoice } = await createRevisionFeeWorld(
      "revision-fee-applied",
    );
    const mark = world.gateway.messages.length;

    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-revision-fee-applied",
      providerChargeId: "provider-revision-fee-applied",
      userId: CUSTOMER_USER,
      chatId: CUSTOMER_CHAT,
    });

    const payments = await revisionFeePayments(world, order.id);
    expect(payments).toHaveLength(1);
    const payment = payments[0];
    expect(payment).toMatchObject({
      id: expect.any(String),
      orderId: order.id,
      revisionRequestId: request.id,
      purpose: "revision_fee",
      amountStars: 100,
      telegramPaymentChargeId: "tg-revision-fee-applied",
      providerPaymentChargeId: "provider-revision-fee-applied",
      telegramUserId: CUSTOMER_USER,
      paidAt: OUTSIDE_WINDOW,
      appliedAt: OUTSIDE_WINDOW,
      refundedAt: null,
      createdAt: OUTSIDE_WINDOW,
    });
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request.id,
      }),
    ).toEqual(payment);

    expect(await world.revisions.get(request.id)).toMatchObject({
      id: request.id,
      status: "submitted",
      feeRequired: true,
      chargeKind: null,
      confirmedAt: null,
      turnaroundDeadlineAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(
      world.scheduler.jobs.filter((job: any) =>
        String(job.dedupeKey).startsWith(`revision:${request.id}:`),
      ),
    ).toEqual([]);
    expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(
      invoice,
    );
    expect(world.gateway.invoiceLinks).toHaveLength(0);

    const reply = await customerReplyTextSince(world, mark);
    expectPersianFeeReply(reply);
    expect(hasPaymentAnomaly(world)).toBe(false);
  });
});
