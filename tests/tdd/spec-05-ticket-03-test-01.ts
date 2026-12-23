import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  OUTSIDE_WINDOW,
  createRevisionFeeCheckoutWorld,
  dataSnapshot,
  makeRevisionFeePayment,
  sendPreCheckout,
} from "./spec-05-ticket-03-harness";

describe("spec-05-ticket-03 Revision Fee pre-checkout approval", () => {
  it("answers ok for an existing revision_fee invoice with the bound Customer, 100 Stars, and XTR", async () => {
    const { world, order, request, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-approved",
    );
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: request.id,
      purpose: "revision_fee",
      amountStars: 100,
    });
    expect(invoice.payload).toBe(`os:invoice:${invoice.id}`);
    const before = dataSnapshot(world);

    const answer = await sendPreCheckout(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chatId: CUSTOMER_CHAT,
      userId: CUSTOMER_USER,
      preCheckoutQueryId: "pcq-revision-fee-approved",
    });

    expect(answer).toMatchObject({
      preCheckoutQueryId: "pcq-revision-fee-approved",
      ok: true,
    });
    expect(answer.errorMessage).toBeUndefined();
    expect(dataSnapshot(world)).toEqual(before);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "submitted",
      feeRequired: true,
    });
    expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(
      invoice,
    );
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
  });

  it("keeps repeated pre-checkout queries consistent and approves each with no state changes", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-repeat",
    );
    const before = dataSnapshot(world);

    for (const queryId of [
      "pcq-revision-fee-repeat-1",
      "pcq-revision-fee-repeat-2",
      "pcq-revision-fee-repeat-3",
    ]) {
      const answer = await sendPreCheckout(world, {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        preCheckoutQueryId: queryId,
      });
      expect(answer).toMatchObject({ preCheckoutQueryId: queryId, ok: true });
    }

    expect(world.gateway.preCheckoutAnswers).toHaveLength(3);
    expect(dataSnapshot(world)).toEqual(before);
  });

  it("approves when an earlier applied Revision Fee Payment for the request was refunded", async () => {
    const { world, order, request, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-refunded",
    );
    world.paymentsRepository.seedPayment(
      makeRevisionFeePayment(order.id, request.id, {
        id: "revision-fee-refunded-payment",
        appliedAt: OUTSIDE_WINDOW,
        refundedAt: OUTSIDE_WINDOW,
      }),
    );
    const before = dataSnapshot(world);

    const answer = await sendPreCheckout(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      preCheckoutQueryId: "pcq-revision-fee-refunded",
    });

    expect(answer).toMatchObject({
      preCheckoutQueryId: "pcq-revision-fee-refunded",
      ok: true,
    });
    expect(dataSnapshot(world)).toEqual(before);
  });

  it("approves despite an applied unrefunded Revision Fee Payment for a different Revision Request", async () => {
    const { world, order, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-other-request",
    );
    world.paymentsRepository.seedPayment(
      makeRevisionFeePayment(order.id, "revision-other-request", {
        id: "revision-fee-other-request-payment",
        appliedAt: OUTSIDE_WINDOW,
        refundedAt: null,
      }),
    );
    const before = dataSnapshot(world);

    const answer = await sendPreCheckout(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      preCheckoutQueryId: "pcq-revision-fee-other-request",
    });

    expect(answer).toMatchObject({
      preCheckoutQueryId: "pcq-revision-fee-other-request",
      ok: true,
    });
    expect(dataSnapshot(world)).toEqual(before);
  });

  it("approves despite an unapplied Revision Fee Payment for the request", async () => {
    const { world, order, request, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-unapplied",
    );
    world.paymentsRepository.seedPayment(
      makeRevisionFeePayment(order.id, request.id, {
        id: "revision-fee-unapplied-payment",
        appliedAt: null,
        refundedAt: null,
      }),
    );
    const before = dataSnapshot(world);

    const answer = await sendPreCheckout(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      preCheckoutQueryId: "pcq-revision-fee-unapplied",
    });

    expect(answer).toMatchObject({
      preCheckoutQueryId: "pcq-revision-fee-unapplied",
      ok: true,
    });
    expect(dataSnapshot(world)).toEqual(before);
  });
});
