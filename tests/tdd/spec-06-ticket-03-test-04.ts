import { describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  createRefundWorld,
  getWithSession,
  loggedInRefundWorld,
  makePayment,
  makeRevisionFeePayment,
  makeRevisionWithStatus,
  makeStateOrder,
  paymentItem,
  refundPayment,
  revisionFeeInvoicesFor,
} from "./spec-06-ticket-03-harness";

describe("spec-06-ticket-03 refund lifecycle separation, cancellation, and audit visibility", () => {
  it("leaves an Awaiting Acceptance Order unchanged when an applied Deposit is refunded", async () => {
    const order = makeStateOrder("awaiting_acceptance", {
      id: "order-t03-refund-deposit-state",
      title: "سفارش پیش‌پرداخت بازپرداخت‌شده",
    });
    const deposit = makePayment({
      id: "payment-t03-state-deposit",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-t03-state-deposit",
      appliedAt: NOW,
      refundedAt: null,
    });
    const world = createRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [deposit],
    });
    const before = await world.orders.get(order.id);
    world.gateway.queueRefundSuccess();

    await refundPayment(world.payments, deposit.id);

    expect(await world.orders.get(order.id)).toEqual(before);
    expect((await world.orders.get(order.id))?.state).toBe(
      "awaiting_acceptance",
    );
    expect(await world.payments.listForOrder(order.id)).toEqual([
      { ...deposit, refundedAt: NOW },
    ]);
  });

  it("leaves a Delivered Order unchanged when an applied Final Payment is refunded", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-t03-refund-final-state",
      title: "سفارش تسویهٔ بازپرداخت‌شده",
    });
    const finalPayment = makePayment({
      id: "payment-t03-state-final",
      orderId: order.id,
      purpose: "final_payment",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-t03-state-final",
      appliedAt: NOW,
      refundedAt: null,
    });
    const world = createRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [finalPayment],
    });
    const before = await world.orders.get(order.id);
    world.gateway.queueRefundSuccess();

    await refundPayment(world.payments, finalPayment.id);

    expect(await world.orders.get(order.id)).toEqual(before);
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(await world.payments.listForOrder(order.id)).toEqual([
      { ...finalPayment, refundedAt: NOW },
    ]);
  });

  it("cancelling an Order refunds nothing automatically and keeps Payment facts", async () => {
    const order = makeStateOrder("awaiting_acceptance", {
      id: "order-t03-cancel-no-refund",
      title: "سفارش لغوشده بدون بازپرداخت",
    });
    const deposit = makePayment({
      id: "payment-t03-cancel-deposit",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-t03-cancel-deposit",
      appliedAt: NOW,
      refundedAt: null,
    });
    const orderWithoutRefund = makeStateOrder("delivered", {
      id: "order-t03-other-with-payment",
      title: "سفارش دیگر با پرداخت",
    });
    const otherPayment = makePayment({
      id: "payment-t03-other-final",
      orderId: orderWithoutRefund.id,
      purpose: "final_payment",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-t03-other-final",
      appliedAt: NOW,
      refundedAt: null,
    });
    const world = createRefundWorld({
      initialNow: NOW,
      orders: [order, orderWithoutRefund],
      payments: [deposit, otherPayment],
    });

    const cancelled = await world.operations.cancelOrder(order.id);

    expect(cancelled).toMatchObject({
      id: order.id,
      state: "cancelled",
      cancelledAt: NOW,
    });
    expect(world.gateway.refundCalls).toEqual([]);
    expect(await world.payments.listForOrder(order.id)).toEqual([deposit]);
    expect(await world.payments.listForOrder(orderWithoutRefund.id)).toEqual([
      otherPayment,
    ]);
    expect(world.paymentsRepository.payments.size).toBe(2);
  });

  it("keeps applied, unattached, and refunded Payments visible on Order and Revision surfaces without deleting them", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-t03-audit-visibility",
      title: "سفارش نمایش ممیزی پرداخت‌ها",
    });
    const revision = makeRevisionWithStatus(order.id, "submitted", {
      id: "revision-t03-audit-visibility",
      contentText: "متن بازنگری ممیزی پرداخت‌ها",
      feeRequired: true,
    });
    const applied = makePayment({
      id: "payment-t03-audit-applied",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-t03-audit-applied",
      appliedAt: NOW,
      refundedAt: null,
    });
    const unattached = makePayment({
      id: "payment-t03-audit-unattached",
      orderId: order.id,
      purpose: "final_payment",
      amountStars: 399,
      telegramPaymentChargeId: "tg-charge-t03-audit-unattached",
      appliedAt: null,
      refundedAt: null,
    });
    const refunded = makeRevisionFeePayment(order.id, revision.id, {
      id: "payment-t03-audit-refunded",
      telegramPaymentChargeId: "tg-charge-t03-audit-refunded",
      appliedAt: NOW,
      refundedAt: LATER,
      paidAt: NOW,
      createdAt: NOW,
    });
    const seeded = [applied, unattached, refunded];
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: seeded,
      revisions: [revision],
    });

    const detail = await getWithSession(
      world.app,
      `/manager/orders/${order.id}`,
      login.rawSessionToken,
    );
    expect(detail.statusCode).toBe(200);
    for (const payment of seeded) {
      expect(detail.body).toContain(payment.telegramPaymentChargeId);
    }
    const appliedItem = paymentItem(
      detail.body,
      applied.telegramPaymentChargeId,
    );
    expect(appliedItem).toMatch(/اعمال[\s\u200c-]*شده/);
    const unattachedItem = paymentItem(
      detail.body,
      unattached.telegramPaymentChargeId,
    );
    expect(unattachedItem).toMatch(/اعمال[\s\u200c-]*نشده/);
    expect(unattachedItem).toMatch(/نیازمند[\s\u200c-]*(بررسی|توجه)/);
    const refundedItem = paymentItem(
      detail.body,
      refunded.telegramPaymentChargeId,
    );
    expect(refundedItem).toMatch(/بازپرداخت[\s\u200c-]*شده/);

    const queue = await getWithSession(
      world.app,
      "/manager/revisions",
      login.rawSessionToken,
    );
    expect(queue.statusCode).toBe(200);
    expect(queue.body).toContain(order.id);
    expect(queue.body).toMatch(/بازپرداخت[\s\u200c-]*شده/);

    const rows = await world.payments.listForOrder(order.id);
    expect(rows).toHaveLength(3);
    for (const payment of seeded) {
      expect(rows.find((row) => row.id === payment.id)).toEqual(payment);
    }
    expect(world.paymentsRepository.payments.size).toBe(3);
    expect(revisionFeeInvoicesFor(world, order.id)).toEqual([]);
  });
});
