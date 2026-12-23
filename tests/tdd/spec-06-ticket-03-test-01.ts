import { describe, expect, it } from "vitest";
import {
  CUSTOMER_USER,
  LATER,
  NOW,
  createRefundPayments,
  makePayment,
  refundPayment,
} from "./spec-06-ticket-03-harness";

function observation(overrides: Record<string, any> = {}) {
  const id = overrides.id ?? "payment-t03-replacement";
  return {
    id,
    orderId: overrides.orderId ?? "order-t03-gates",
    revisionRequestId: overrides.revisionRequestId ?? null,
    purpose: overrides.purpose ?? "deposit",
    amountStars: overrides.amountStars ?? 400,
    telegramPaymentChargeId:
      overrides.telegramPaymentChargeId ?? `tg-charge-${id}`,
    providerPaymentChargeId:
      overrides.providerPaymentChargeId ?? `provider-${id}`,
    telegramUserId: CUSTOMER_USER,
    paidAt: NOW,
    ...overrides,
  };
}

describe("spec-06-ticket-03 payment gate exclusion and applied slot reuse", () => {
  it("excludes refunded applied Deposit, Final Payment, and Revision Fee from gate queries while keeping them visible and allowing replacements", async () => {
    const orderId = "order-t03-gates";
    const revisionId = "revision-t03-gates";
    const deposit = makePayment({
      id: "payment-t03-deposit",
      orderId,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-t03-deposit",
      appliedAt: NOW,
      refundedAt: null,
    });
    const finalPayment = makePayment({
      id: "payment-t03-final",
      orderId,
      purpose: "final_payment",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-t03-final",
      appliedAt: NOW,
      refundedAt: null,
    });
    const revisionFee = makePayment({
      id: "payment-t03-fee",
      orderId,
      revisionRequestId: revisionId,
      purpose: "revision_fee",
      amountStars: 100,
      telegramPaymentChargeId: "tg-charge-t03-fee",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { payments, gateway } = createRefundPayments({
      initialNow: NOW,
      payments: [deposit, finalPayment, revisionFee],
    });

    gateway.queueRefundSuccess();
    gateway.queueRefundSuccess();
    gateway.queueRefundSuccess();
    await refundPayment(payments, deposit.id);
    await refundPayment(payments, finalPayment.id);
    await refundPayment(payments, revisionFee.id);

    expect(
      await payments.findApplied({ orderId, purpose: "deposit" }),
    ).toBeNull();
    expect(
      await payments.findApplied({ orderId, purpose: "final_payment" }),
    ).toBeNull();
    expect(
      await payments.findApplied({
        orderId,
        purpose: "revision_fee",
        revisionRequestId: revisionId,
      }),
    ).toBeNull();

    const refundedRows = await payments.listForOrder(orderId);
    expect(refundedRows).toHaveLength(3);
    for (const payment of [deposit, finalPayment, revisionFee]) {
      expect(
        refundedRows.find((row) => row.id === payment.id),
      ).toMatchObject({
        id: payment.id,
        purpose: payment.purpose,
        amountStars: payment.amountStars,
        telegramPaymentChargeId: payment.telegramPaymentChargeId,
        appliedAt: NOW,
        refundedAt: NOW,
      });
    }

    const depositReplacement = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-t03-deposit-replacement",
        orderId,
        purpose: "deposit",
        telegramPaymentChargeId: "tg-charge-t03-deposit-replacement",
      }),
    );
    const finalReplacement = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-t03-final-replacement",
        orderId,
        purpose: "final_payment",
        telegramPaymentChargeId: "tg-charge-t03-final-replacement",
      }),
    );
    const feeReplacement = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-t03-fee-replacement",
        orderId,
        revisionRequestId: revisionId,
        purpose: "revision_fee",
        amountStars: 100,
        telegramPaymentChargeId: "tg-charge-t03-fee-replacement",
      }),
    );

    await expect(
      payments.markApplied(depositReplacement.payment.id),
    ).resolves.toBeUndefined();
    await expect(
      payments.markApplied(finalReplacement.payment.id),
    ).resolves.toBeUndefined();
    await expect(
      payments.markApplied(feeReplacement.payment.id),
    ).resolves.toBeUndefined();

    expect(
      await payments.findApplied({ orderId, purpose: "deposit" }),
    ).toMatchObject({ id: depositReplacement.payment.id });
    expect(
      await payments.findApplied({ orderId, purpose: "final_payment" }),
    ).toMatchObject({ id: finalReplacement.payment.id });
    expect(
      await payments.findApplied({
        orderId,
        purpose: "revision_fee",
        revisionRequestId: revisionId,
      }),
    ).toMatchObject({ id: feeReplacement.payment.id });

    const allRows = await payments.listForOrder(orderId);
    expect(allRows).toHaveLength(6);
    expect(allRows.filter((row) => row.refundedAt !== null)).toHaveLength(3);
  });

  it("keeps refunded rows when replacement payments are applied at a later time", async () => {
    const orderId = "order-t03-later-replacement";
    const first = makePayment({
      id: "payment-t03-first",
      orderId,
      purpose: "deposit",
      telegramPaymentChargeId: "tg-charge-t03-first",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { payments, gateway, clock } = createRefundPayments({
      initialNow: NOW,
      payments: [first],
    });
    gateway.queueRefundSuccess();
    clock.set(LATER);
    await refundPayment(payments, first.id);

    const replacement = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-t03-second",
        orderId,
        telegramPaymentChargeId: "tg-charge-t03-second",
      }),
    );
    await payments.markApplied(replacement.payment.id);

    expect(
      await payments.findApplied({ orderId, purpose: "deposit" }),
    ).toMatchObject({ id: replacement.payment.id, refundedAt: null });
    const rows = await payments.listForOrder(orderId);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === first.id)).toMatchObject({
      appliedAt: NOW,
      refundedAt: LATER,
    });
  });
});
