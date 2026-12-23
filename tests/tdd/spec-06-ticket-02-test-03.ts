import { describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  createRefundPayments,
  loggedInRefundWorld,
  makePayment,
  makeStateOrder,
  postRefund,
  refundPayment,
} from "./spec-06-ticket-02-harness";

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

describe("spec-06-ticket-02 serialized and state-guarded refunds", () => {
  it("issues at most one Telegram refund and records one refunded marker for concurrent calls", async () => {
    const { payments, gateway, clock } = createRefundPayments();
    const recorded = await payments.recordSuccessfulPayment({
      id: "payment-concurrent",
      orderId: "order-concurrent",
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-concurrent",
      providerPaymentChargeId: "provider-concurrent",
      telegramUserId: "telegram-user-concurrent",
      paidAt: NOW,
    });
    await payments.markApplied(recorded.payment.id);
    clock.set(LATER);
    gateway.queueRefundSuccess();

    let release!: () => void;
    gateway.refundGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = refundPayment(payments, recorded.payment.id).then(
      (value) => ({ status: "fulfilled" as const, value }),
      (reason) => ({ status: "rejected" as const, reason }),
    );
    await gateway.waitForRefundCalls(1);
    const second = refundPayment(payments, recorded.payment.id).then(
      (value) => ({ status: "fulfilled" as const, value }),
      (reason) => ({ status: "rejected" as const, reason }),
    );

    await delay(20);
    expect(gateway.refundCalls).toHaveLength(1);

    release();
    const outcomes = await Promise.all([first, second]);

    expect(gateway.refundCalls).toHaveLength(1);
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    const rows = await payments.listForOrder("order-concurrent");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: recorded.payment.id,
      refundedAt: LATER,
    });
  });

  it("treats a double-clicked dashboard refund as one Telegram refund and one refunded Payment", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-double-click",
      title: "سفارش دوبار کلیک",
    });
    const payment = makePayment({
      id: "payment-double-click",
      orderId: order.id,
      telegramPaymentChargeId: "tg-charge-double-click",
      telegramUserId: "telegram-user-double-click",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });
    world.gateway.queueRefundSuccess();

    let release!: () => void;
    world.gateway.refundGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = postRefund(
      world,
      login.rawSessionToken,
      payment.id,
      login.csrfToken,
    );
    const second = postRefund(
      world,
      login.rawSessionToken,
      payment.id,
      login.csrfToken,
    );

    await world.gateway.waitForRefundCalls(1);
    await delay(25);
    expect(world.gateway.refundCalls).toHaveLength(1);

    release();
    const responses = await Promise.all([first, second]);

    expect(world.gateway.refundCalls).toHaveLength(1);
    expect(responses.filter((response) => response.statusCode === 303)).toHaveLength(1);
    const rows = await world.payments.listForOrder(order.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: payment.id,
      refundedAt: NOW,
    });
  });
});
