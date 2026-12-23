import { describe, expect, it } from "vitest";
import {
  NOW,
  getWithSession,
  loggedInRefundWorld,
  makePayment,
  makeRevisionWithStatus,
  makeStateOrder,
  paymentItem,
  postRefund,
} from "./spec-06-ticket-02-harness";

describe("spec-06-ticket-02 refund lifecycle separation and audit visibility", () => {
  it("refunds an applied Deposit after Awaiting Acceptance without changing the Order state", async () => {
    const order = makeStateOrder("awaiting_acceptance", {
      id: "order-refund-awaiting-acceptance",
      title: "سفارش در انتظار تأیید پس از بازپرداخت",
    });
    const payment = makePayment({
      id: "payment-refund-deposit",
      orderId: order.id,
      purpose: "deposit",
      telegramPaymentChargeId: "tg-charge-refund-deposit",
      telegramUserId: "telegram-user-refund-deposit",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });
    const orderBefore = await world.orders.get(order.id);

    const response = await postRefund(
      world,
      login.rawSessionToken,
      payment.id,
      login.csrfToken,
    );

    expect(response.statusCode).toBe(303);
    expect(await world.orders.get(order.id)).toEqual(orderBefore);
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_acceptance");
    const rows = await world.payments.listForOrder(order.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: payment.id,
      appliedAt: NOW,
      refundedAt: NOW,
    });

    const detail = await getWithSession(
      world.app,
      `/manager/orders/${order.id}`,
      login.rawSessionToken,
    );
    const item = paymentItem(detail.body, payment.telegramPaymentChargeId);
    expect(item).toMatch(/بازپرداخت[\s\u200c-]*شده/);
    expect(item).not.toContain(`/manager/payments/${payment.id}/refund`);
  });

  it("refunds an applied Final Payment on a Delivered Order without changing the Order state", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-refund-delivered-final",
      title: "سفارش تحویل‌شده پس از بازپرداخت تسویه",
    });
    const payment = makePayment({
      id: "payment-refund-final",
      orderId: order.id,
      purpose: "final_payment",
      telegramPaymentChargeId: "tg-charge-refund-final",
      telegramUserId: "telegram-user-refund-final",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });
    const orderBefore = await world.orders.get(order.id);

    const response = await postRefund(
      world,
      login.rawSessionToken,
      payment.id,
      login.csrfToken,
    );

    expect(response.statusCode).toBe(303);
    expect(await world.orders.get(order.id)).toEqual(orderBefore);
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    const rows = await world.payments.listForOrder(order.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: payment.id,
      appliedAt: NOW,
      refundedAt: NOW,
    });
  });

  it("refunds a paid Revision Fee on a Withdrawn request without changing the Order or Revision state", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-refund-withdrawn-revision",
      title: "سفارش بازنگری پس‌گرفته‌شده",
    });
    const revision = makeRevisionWithStatus(order.id, "withdrawn", {
      id: "revision-refund-withdrawn",
      contentText: "متن درخواست بازنگری پس‌گرفته‌شده",
      feeRequired: true,
      chargeKind: "fee",
    });
    const payment = makePayment({
      id: "payment-refund-revision-fee",
      orderId: order.id,
      revisionRequestId: revision.id,
      purpose: "revision_fee",
      amountStars: 100,
      telegramPaymentChargeId: "tg-charge-refund-revision-fee",
      telegramUserId: "telegram-user-refund-revision-fee",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
      revisions: [revision],
    });
    const orderBefore = await world.orders.get(order.id);
    const revisionBefore = await world.revisions.get(revision.id);

    const response = await postRefund(
      world,
      login.rawSessionToken,
      payment.id,
      login.csrfToken,
    );

    expect(response.statusCode).toBe(303);
    expect(world.gateway.refundCalls).toEqual([
      {
        userId: payment.telegramUserId,
        telegramPaymentChargeId: payment.telegramPaymentChargeId,
      },
    ]);
    expect(await world.orders.get(order.id)).toEqual(orderBefore);
    expect(await world.revisions.get(revision.id)).toEqual(revisionBefore);
    expect((await world.revisions.get(revision.id))?.status).toBe("withdrawn");

    const rows = await world.payments.listForOrder(order.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: payment.id,
      purpose: "revision_fee",
      revisionRequestId: revision.id,
      amountStars: 100,
      appliedAt: NOW,
      refundedAt: NOW,
    });

    const detail = await getWithSession(
      world.app,
      `/manager/orders/${order.id}`,
      login.rawSessionToken,
    );
    expect(detail.statusCode).toBe(200);
    expect(detail.body).toContain(revision.contentText!);
    expect(detail.body).toContain("پس‌گرفته‌شده");
    const item = paymentItem(detail.body, payment.telegramPaymentChargeId);
    expect(item).toMatch(/بازپرداخت[\s\u200c-]*شده/);
    expect(item).not.toContain(`/manager/payments/${payment.id}/refund`);
  });
});
