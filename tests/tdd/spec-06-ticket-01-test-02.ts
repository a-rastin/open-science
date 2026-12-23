import { describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  createDashboardWorld,
  createPaymentsOnly,
  makePayment,
  makeStateOrder,
  paymentReadModel,
} from "./spec-06-ticket-01-harness";

function observation(overrides: Record<string, any> = {}) {
  const id = overrides.id ?? "payment-1";
  return {
    id,
    orderId: "order-invariants",
    revisionRequestId: null,
    purpose: "deposit" as const,
    amountStars: 400,
    telegramPaymentChargeId: `charge-${id}`,
    providerPaymentChargeId: `provider-${id}`,
    telegramUserId: "telegram-user-invariants",
    paidAt: NOW,
    ...overrides,
  };
}

describe("spec-06-ticket-01 repository invariants for Payment facts", () => {
  it("enforces positive whole-Star amount, Revision Request reference iff revision_fee, and unique charge id on insert and update", async () => {
    const { repository } = createPaymentsOnly();

    for (const invalidAmount of [0, -100, 1.5]) {
      await expect(
        repository.insertPayment(
          makePayment({
            id: `payment-bad-amount-${invalidAmount}`,
            orderId: "order-bad-amount",
            amountStars: invalidAmount,
            telegramPaymentChargeId: `charge-bad-${invalidAmount}`,
            providerPaymentChargeId: `provider-bad-${invalidAmount}`,
          }),
        ),
      ).rejects.toThrow();
    }

    await expect(
      repository.insertPayment(
        makePayment({
          id: "payment-deposit-with-revision",
          orderId: "order-invariant-deposit",
          purpose: "deposit",
          revisionRequestId: "revision-should-not-exist",
          telegramPaymentChargeId: "charge-deposit-with-revision",
        }),
      ),
    ).rejects.toThrow();

    await expect(
      repository.insertPayment(
        makePayment({
          id: "payment-fee-without-revision",
          orderId: "order-invariant-fee",
          purpose: "revision_fee",
          revisionRequestId: null,
          amountStars: 100,
          telegramPaymentChargeId: "charge-fee-without-revision",
        }),
      ),
    ).rejects.toThrow();

    const valid = makePayment({
      id: "payment-valid-deposit",
      orderId: "order-invariant-valid",
      purpose: "deposit",
      revisionRequestId: null,
      telegramPaymentChargeId: "charge-valid-deposit",
    });
    await repository.insertPayment(valid);
    await expect(
      repository.insertPayment({
        ...valid,
        id: "payment-duplicate-charge-insert",
        orderId: "order-invariant-other",
      }),
    ).rejects.toThrow();

    const another = makePayment({
      id: "payment-valid-second",
      orderId: "order-invariant-valid",
      purpose: "deposit",
      revisionRequestId: null,
      telegramPaymentChargeId: "charge-valid-second",
    });
    await repository.insertPayment(another);
    await expect(
      repository.updatePayment({
        ...another,
        telegramPaymentChargeId: "charge-valid-deposit",
      }),
    ).rejects.toThrow();

    await repository.insertPayment(
      makePayment({
        id: "payment-valid-fee",
        orderId: "order-invariant-valid",
        purpose: "revision_fee",
        revisionRequestId: "revision-valid",
        amountStars: 100,
        telegramPaymentChargeId: "charge-valid-fee",
      }),
    );
  });

  it("allows one applied unrefunded Deposit/Final Payment per Order and purpose and one applied unrefunded Revision Fee per Revision Request", async () => {
    const { payments } = createPaymentsOnly();

    const deposit = await payments.recordSuccessfulPayment(
      observation({ id: "payment-deposit-first", orderId: "order-slot" }),
    );
    await payments.markApplied(deposit.payment.id);

    const secondDeposit = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-deposit-second",
        orderId: "order-slot",
        telegramPaymentChargeId: "charge-deposit-second",
        providerPaymentChargeId: "provider-deposit-second",
      }),
    );
    await expect(payments.markApplied(secondDeposit.payment.id)).rejects.toThrow();

    const finalPayment = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-final-first",
        orderId: "order-slot",
        purpose: "final_payment",
        telegramPaymentChargeId: "charge-final-first",
        providerPaymentChargeId: "provider-final-first",
      }),
    );
    await payments.markApplied(finalPayment.payment.id);

    const secondFinalPayment = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-final-second",
        orderId: "order-slot",
        purpose: "final_payment",
        telegramPaymentChargeId: "charge-final-second",
        providerPaymentChargeId: "provider-final-second",
      }),
    );
    await expect(
      payments.markApplied(secondFinalPayment.payment.id),
    ).rejects.toThrow();

    const fee = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-fee-first",
        orderId: "order-slot",
        revisionRequestId: "revision-slot-1",
        purpose: "revision_fee",
        amountStars: 100,
        telegramPaymentChargeId: "charge-fee-first",
        providerPaymentChargeId: "provider-fee-first",
      }),
    );
    await payments.markApplied(fee.payment.id);

    const secondFee = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-fee-second",
        orderId: "order-slot",
        revisionRequestId: "revision-slot-1",
        purpose: "revision_fee",
        amountStars: 100,
        telegramPaymentChargeId: "charge-fee-second",
        providerPaymentChargeId: "provider-fee-second",
      }),
    );
    await expect(payments.markApplied(secondFee.payment.id)).rejects.toThrow();

    const otherFee = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-fee-other",
        orderId: "order-slot",
        revisionRequestId: "revision-slot-2",
        purpose: "revision_fee",
        amountStars: 100,
        telegramPaymentChargeId: "charge-fee-other",
        providerPaymentChargeId: "provider-fee-other",
      }),
    );
    await expect(payments.markApplied(otherFee.payment.id)).resolves.toBeUndefined();
  });

  it("allows unattached extras and a fresh applied Payment after a refund, recording the refund marker on the same row", async () => {
    const { payments, repository } = createPaymentsOnly();

    const first = await payments.recordSuccessfulPayment(
      observation({ id: "payment-refund-first", orderId: "order-refund-slot" }),
    );
    await payments.markApplied(first.payment.id);

    const extra = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-extra",
        orderId: "order-refund-slot",
        amountStars: 399,
        telegramPaymentChargeId: "charge-extra",
        providerPaymentChargeId: "provider-extra",
      }),
    );
    const rowsBeforeRefund = await payments.listForOrder("order-refund-slot");
    expect(rowsBeforeRefund).toHaveLength(2);
    expect(
      rowsBeforeRefund.find((row: any) => row.id === extra.payment.id),
    ).toMatchObject({ appliedAt: null, refundedAt: null });

    const firstRow = rowsBeforeRefund.find((row: any) => row.id === first.payment.id);
    await repository.updatePayment({ ...firstRow, refundedAt: LATER });
    const rowsAfterRefund = await payments.listForOrder("order-refund-slot");
    expect(rowsAfterRefund).toHaveLength(2);
    const refunded = rowsAfterRefund.find((row: any) => row.id === first.payment.id);
    expect(refunded).toMatchObject({
      id: first.payment.id,
      appliedAt: NOW,
      refundedAt: LATER,
      amountStars: 400,
    });
    expect(paymentReadModel(refunded)).toMatchObject({
      purposeLabel: "پیش‌پرداخت",
      status: "refunded",
      needsAttention: false,
    });

    const fresh = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-fresh-after-refund",
        orderId: "order-refund-slot",
        telegramPaymentChargeId: "charge-fresh-after-refund",
        providerPaymentChargeId: "provider-fresh-after-refund",
      }),
    );
    await expect(payments.markApplied(fresh.payment.id)).resolves.toBeUndefined();
    expect(
      await payments.findApplied({
        orderId: "order-refund-slot",
        purpose: "deposit",
      }),
    ).toMatchObject({ id: fresh.payment.id });
  });

  it("keeps Payment facts when the Order is cancelled rather than cascading delete", async () => {
    const order = makeStateOrder("in_progress", {
      id: "order-no-cascade-delete",
      title: "سفارش بدون حذف آبشاری",
    });
    const payment = makePayment({
      id: "payment-kept-after-cancel",
      orderId: order.id,
      telegramPaymentChargeId: "charge-kept-after-cancel",
    });
    const world = createDashboardWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });

    await world.orders.cancel(order.id, "manager");

    expect(await world.payments.listForOrder(order.id)).toEqual([payment]);
  });
});
