import { describe, expect, it } from "vitest";
import {
  FLASH_COOKIE,
  FakeTelegramError,
  LATER,
  NOW,
  SESSION_COOKIE,
  authRefusal,
  errorBlockText,
  findCookie,
  flashFromResponse,
  getWithSession,
  header,
  headerLocation,
  loggedInRefundWorld,
  makePayment,
  makeStateOrder,
  paymentItem,
  postForm,
  postRefund,
  refundPath,
  snapshotRefundWorld,
} from "./spec-06-ticket-02-harness";

function persian(text: string) {
  return /[\u0600-\u06FF]/.test(text);
}

describe("spec-06-ticket-02 Manager Order detail refund controls and HTTP contract", () => {
  it("renders the refund form only for unrefunded Payments", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-refund-controls",
      title: "سفارش کنترل بازپرداخت",
    });
    const appliedUnrefunded = makePayment({
      id: "payment-unrefunded-applied",
      orderId: order.id,
      telegramPaymentChargeId: "tg-charge-unrefunded-applied",
      appliedAt: NOW,
      refundedAt: null,
    });
    const unattachedUnrefunded = makePayment({
      id: "payment-unrefunded-unattached",
      orderId: order.id,
      purpose: "final_payment",
      amountStars: 399,
      telegramPaymentChargeId: "tg-charge-unrefunded-unattached",
      appliedAt: null,
      refundedAt: null,
    });
    const refunded = makePayment({
      id: "payment-already-refunded-final",
      orderId: order.id,
      purpose: "final_payment",
      telegramPaymentChargeId: "tg-charge-already-refunded-final",
      appliedAt: NOW,
      refundedAt: LATER,
    });

    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [appliedUnrefunded, unattachedUnrefunded, refunded],
    });

    const response = await getWithSession(
      world.app,
      `/manager/orders/${order.id}`,
      login.rawSessionToken,
    );

    expect(response.statusCode).toBe(200);
    for (const payment of [appliedUnrefunded, unattachedUnrefunded]) {
      const item = paymentItem(response.body, payment.telegramPaymentChargeId);
      expect(item).toContain(`action="${refundPath(payment.id)}"`);
      expect(item).toContain('name="csrf_token"');
      expect(item).toMatch(/بازپرداخت/);
    }

    expect(response.body).not.toContain(`action="${refundPath(refunded.id)}"`);
    const refundedItem = paymentItem(
      response.body,
      refunded.telegramPaymentChargeId,
    );
    expect(refundedItem).not.toContain(refundPath(refunded.id));
    expect(refundedItem).toMatch(/بازپرداخت[\s\u200c-]*شده/);
  });

  it("redirects after success with a Persian flash and does not repeat the refund on refresh", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-refund-redirect",
      title: "سفارش هدایت پس از بازپرداخت",
    });
    const payment = makePayment({
      id: "payment-refund-redirect",
      orderId: order.id,
      telegramPaymentChargeId: "tg-charge-refund-redirect",
      telegramUserId: "telegram-user-refund-redirect",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });
    world.gateway.queueRefundSuccess();

    const response = await postRefund(
      world,
      login.rawSessionToken,
      payment.id,
      login.csrfToken,
    );

    expect(response.statusCode).toBe(303);
    const location = headerLocation(response);
    expect(location).toBe(`/manager/orders/${order.id}`);
    const flash = flashFromResponse(response);
    expect(flash).toBeTruthy();
    expect(persian(flash!)).toBe(true);
    expect(flash!).toMatch(/بازپرداخت/);
    expect(world.gateway.refundCalls).toEqual([
      {
        userId: payment.telegramUserId,
        telegramPaymentChargeId: payment.telegramPaymentChargeId,
      },
    ]);

    const afterRefund = await world.payments.listForOrder(order.id);
    expect(afterRefund).toHaveLength(1);
    expect(afterRefund[0]).toMatchObject({
      id: payment.id,
      appliedAt: NOW,
      refundedAt: NOW,
    });

    const flashLine = findCookie(response, FLASH_COOKIE);
    expect(flashLine).toBeTruthy();
    const flashCookie = flashLine!.split(";")[0];
    const followed = await getWithSession(
      world.app,
      location!,
      login.rawSessionToken,
      {
        cookie: `${SESSION_COOKIE}=${login.rawSessionToken}; ${flashCookie}`,
      },
    );
    expect(followed.statusCode).toBe(200);
    expect(followed.body).toContain('class="flash"');
    expect(followed.body).toContain(flash!);

    const refreshed = await getWithSession(
      world.app,
      location!,
      login.rawSessionToken,
    );
    expect(refreshed.statusCode).toBe(200);
    expect(world.gateway.refundCalls).toHaveLength(1);
    expect((await world.payments.listForOrder(order.id))[0].refundedAt).toEqual(
      NOW,
    );
  });

  it("refuses unauthenticated refunds and changes nothing with a forged or missing CSRF token", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-refund-protection",
      title: "سفارش حفاظت بازپرداخت",
    });
    const payment = makePayment({
      id: "payment-refund-protection",
      orderId: order.id,
      telegramPaymentChargeId: "tg-charge-refund-protection",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });
    const before = snapshotRefundWorld(world);

    const unauthenticated = await postForm(
      world.app,
      refundPath(payment.id),
      { csrf_token: login.csrfToken },
      {},
    );
    expect(authRefusal(unauthenticated)).toBeTruthy();
    expect(world.gateway.refundCalls).toHaveLength(0);
    expect(snapshotRefundWorld(world)).toEqual(before);

    for (const token of ["forged-csrf-token", undefined]) {
      const forged = await postRefund(
        world,
        login.rawSessionToken,
        payment.id,
        token,
      );
      expect(forged.statusCode).toBe(400);
      expect(persian(forged.body)).toBe(true);
      expect(world.gateway.refundCalls).toHaveLength(0);
      expect(snapshotRefundWorld(world)).toEqual(before);
    }
  });

  it("re-renders the Order detail with a Persian reason and no state change when the Payment is already refunded", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-refund-guard-failure",
      title: "سفارش خطای بازپرداخت",
    });
    const payment = makePayment({
      id: "payment-refund-guard-failure",
      orderId: order.id,
      telegramPaymentChargeId: "tg-charge-refund-guard-failure",
      appliedAt: NOW,
      refundedAt: LATER,
    });
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });
    const before = snapshotRefundWorld(world);

    const response = await postRefund(
      world,
      login.rawSessionToken,
      payment.id,
      login.csrfToken,
    );

    expect(response.statusCode).not.toBe(303);
    expect(header(response, "content-type")).toContain("text/html");
    const error = errorBlockText(response.body);
    expect(error).toBeTruthy();
    expect(persian(error)).toBe(true);
    expect(response.body).toContain(order.title!);
    expect(world.gateway.refundCalls).toHaveLength(0);
    expect(snapshotRefundWorld(world)).toEqual(before);
  });

  it("re-renders the Order detail with a Persian reason and no state change when Telegram rejects the refund", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-refund-telegram-failure",
      title: "سفارش خطای تلگرام",
    });
    const payment = makePayment({
      id: "payment-refund-telegram-failure",
      orderId: order.id,
      telegramPaymentChargeId: "tg-charge-refund-telegram-failure",
      appliedAt: NOW,
      refundedAt: null,
    });
    const { world, login } = await loggedInRefundWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });
    world.gateway.queueRefundError(
      new FakeTelegramError(429, "Too Many Requests: retry after 7", {
        retryable: true,
        retryAfterSeconds: 7,
      }),
    );
    const before = snapshotRefundWorld(world);

    const response = await postRefund(
      world,
      login.rawSessionToken,
      payment.id,
      login.csrfToken,
    );

    expect(response.statusCode).not.toBe(303);
    expect(header(response, "content-type")).toContain("text/html");
    const error = errorBlockText(response.body);
    expect(error).toBeTruthy();
    expect(persian(error)).toBe(true);
    expect(response.body).toContain(order.title!);
    expect(world.gateway.refundCalls).toEqual([
      {
        userId: payment.telegramUserId,
        telegramPaymentChargeId: payment.telegramPaymentChargeId,
      },
    ]);
    expect(snapshotRefundWorld(world)).toEqual(before);
  });
});
