import { describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  createPaymentsOnly,
  paymentPurposeLabels,
  paymentReadModel,
} from "./spec-06-ticket-01-harness";

function observation(overrides: Record<string, any> = {}) {
  const id = overrides.id ?? "payment-1";
  return {
    id,
    orderId: "order-read-model",
    revisionRequestId: null,
    purpose: "deposit" as const,
    amountStars: 475,
    telegramPaymentChargeId: `charge-${id}`,
    providerPaymentChargeId: `provider-${id}`,
    telegramUserId: "telegram-user-read-model",
    paidAt: NOW,
    ...overrides,
  };
}

describe("spec-06-ticket-01 Payments read model, purpose labels, and classification", () => {
  it("exposes the glossary purpose labels from Payments", () => {
    expect(paymentPurposeLabels()).toEqual({
      deposit: "پیش‌پرداخت",
      final_payment: "تسویه",
      revision_fee: "هزینهٔ بازنگری",
    });
  });

  it("returns the full recorded Payment facts with purpose label, applied status, and no attention flag", async () => {
    const { payments } = createPaymentsOnly();
    const recorded = await payments.recordSuccessfulPayment(observation());
    await payments.markApplied(recorded.payment.id);

    const [stored] = await payments.listForOrder("order-read-model");
    expect(paymentReadModel(stored)).toMatchObject({
      id: recorded.payment.id,
      orderId: "order-read-model",
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 475,
      telegramPaymentChargeId: `charge-${recorded.payment.id}`,
      providerPaymentChargeId: `provider-${recorded.payment.id}`,
      telegramUserId: "telegram-user-read-model",
      paidAt: NOW,
      appliedAt: NOW,
      refundedAt: null,
      createdAt: NOW,
      purposeLabel: "پیش‌پرداخت",
      status: "applied",
      needsAttention: false,
    });
  });

  it("classifies an unapplied extra Payment as unattached with a visible attention flag", async () => {
    const { payments } = createPaymentsOnly();
    const recorded = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-unattached",
        orderId: "order-unattached",
        amountStars: 399,
        telegramPaymentChargeId: "charge-unattached",
        providerPaymentChargeId: "provider-unattached",
      }),
    );

    const [stored] = await payments.listForOrder("order-unattached");
    expect(paymentReadModel(stored)).toMatchObject({
      id: recorded.payment.id,
      orderId: "order-unattached",
      purpose: "deposit",
      amountStars: 399,
      appliedAt: null,
      refundedAt: null,
      purposeLabel: "پیش‌پرداخت",
      status: "unattached",
      needsAttention: true,
    });
  });

  it("classifies a refunded Revision Fee as refunded with its Revision Request reference and fee label", async () => {
    const { payments, repository } = createPaymentsOnly();
    const recorded = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-fee-refunded",
        orderId: "order-refunded",
        revisionRequestId: "revision-refunded",
        purpose: "revision_fee",
        amountStars: 100,
        telegramPaymentChargeId: "charge-fee-refunded",
        providerPaymentChargeId: "provider-fee-refunded",
      }),
    );
    await payments.markApplied(recorded.payment.id);
    const [applied] = await payments.listForOrder("order-refunded");
    await repository.updatePayment({ ...applied, refundedAt: LATER });

    const [refunded] = await payments.listForOrder("order-refunded");
    expect(paymentReadModel(refunded)).toMatchObject({
      id: recorded.payment.id,
      orderId: "order-refunded",
      revisionRequestId: "revision-refunded",
      purpose: "revision_fee",
      amountStars: 100,
      appliedAt: NOW,
      refundedAt: LATER,
      purposeLabel: "هزینهٔ بازنگری",
      status: "refunded",
      needsAttention: false,
    });
  });
});
