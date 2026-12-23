import { describe, expect, it } from "vitest";
import {
  CUSTOMER_USER,
  FakeTelegramError,
  LATER,
  NOW,
  createRefundPayments,
  makePayment,
  refundPayment,
} from "./spec-06-ticket-02-harness";

function observation(overrides: Record<string, any> = {}) {
  const id = overrides.id ?? "payment-refund-1";
  return {
    id,
    orderId: "order-refund-1",
    revisionRequestId: null,
    purpose: "deposit" as const,
    amountStars: 400,
    telegramPaymentChargeId: `tg-charge-${id}`,
    providerPaymentChargeId: `provider-${id}`,
    telegramUserId: CUSTOMER_USER,
    paidAt: NOW,
    ...overrides,
  };
}

describe("spec-06-ticket-02 Payments refund operation", () => {
  it("refunds through Telegram with the Payment's user id and charge id and records refunded_at on the same row only after Telegram accepts", async () => {
    const { payments, gateway, clock, repository } = createRefundPayments();
    const recorded = await payments.recordSuccessfulPayment(observation());
    await payments.markApplied(recorded.payment.id);
    clock.set(LATER);
    gateway.queueRefundSuccess();

    let release!: () => void;
    gateway.refundGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const pending = refundPayment(payments, recorded.payment.id);
    await gateway.waitForRefundCalls(1);

    const duringCall = await payments.listForOrder("order-refund-1");
    expect(duringCall).toHaveLength(1);
    expect(duringCall[0]).toMatchObject({
      id: recorded.payment.id,
      appliedAt: NOW,
      refundedAt: null,
    });
    expect(gateway.refundCalls).toEqual([
      {
        userId: CUSTOMER_USER,
        telegramPaymentChargeId: `tg-charge-${recorded.payment.id}`,
      },
    ]);

    release();
    await pending;

    const rows = await payments.listForOrder("order-refund-1");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      id: recorded.payment.id,
      orderId: "order-refund-1",
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: `tg-charge-${recorded.payment.id}`,
      providerPaymentChargeId: `provider-${recorded.payment.id}`,
      telegramUserId: CUSTOMER_USER,
      paidAt: NOW,
      appliedAt: NOW,
      refundedAt: LATER,
      createdAt: NOW,
    });
    expect(repository.payments.size).toBe(1);
    expect(gateway.refundCalls).toHaveLength(1);
  });

  it("rejects an already-refunded Payment without calling Telegram or changing the row", async () => {
    const alreadyRefunded = makePayment({
      id: "payment-already-refunded",
      orderId: "order-already-refunded",
      telegramPaymentChargeId: "tg-charge-already-refunded",
      refundedAt: LATER,
    });
    const { payments, gateway } = createRefundPayments({
      payments: [alreadyRefunded],
    });

    let caught: any;
    try {
      await refundPayment(payments, alreadyRefunded.id);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeTruthy();
    expect(caught.code ?? caught.errorCode).toBeTruthy();
    expect(gateway.refundCalls).toHaveLength(0);
    expect(await payments.listForOrder(alreadyRefunded.orderId)).toEqual([
      alreadyRefunded,
    ]);
  });

  it("records nothing when the Telegram refund fails and surfaces a typed error", async () => {
    const { payments, gateway, repository } = createRefundPayments();
    const recorded = await payments.recordSuccessfulPayment(
      observation({ id: "payment-refund-fails", orderId: "order-refund-fails" }),
    );
    await payments.markApplied(recorded.payment.id);

    const telegramFailure = new FakeTelegramError(
      429,
      "Too Many Requests: retry after 7",
      { retryable: true, retryAfterSeconds: 7 },
    );
    gateway.queueRefundError(telegramFailure);
    const beforeSnapshot = repository.snapshot();
    const beforeRows = await payments.listForOrder("order-refund-fails");

    let caught: any;
    try {
      await refundPayment(payments, recorded.payment.id);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeTruthy();
    expect(caught.errorCode === 429 || typeof caught.code === "string").toBe(
      true,
    );
    if (typeof caught.retryable === "boolean") {
      expect(caught.retryable).toBe(true);
    }
    expect(gateway.refundCalls).toEqual([
      {
        userId: CUSTOMER_USER,
        telegramPaymentChargeId: `tg-charge-${recorded.payment.id}`,
      },
    ]);
    expect(await payments.listForOrder("order-refund-fails")).toEqual(
      beforeRows,
    );
    expect(repository.snapshot()).toEqual(beforeSnapshot);
  });
});
