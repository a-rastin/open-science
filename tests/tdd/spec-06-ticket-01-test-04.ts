import { describe, expect, it } from "vitest";
import {
  APPLIED_STATUS,
  ATTENTION_FLAG,
  LATER,
  NOW,
  REFUNDED_STATUS,
  UNATTACHED_STATUS,
  getWithSession,
  jalali,
  loggedInWorld,
  makePayment,
  makeRevisionWithStatus,
  makeStateOrder,
  paymentItem,
  seedRevision,
} from "./spec-06-ticket-01-harness";

describe("spec-06-ticket-01 Manager Order detail Payment surfaces", () => {
  it("lists every Payment with purpose label, Persian-digit whole-Star amount, Telegram user id, charge id, Jalali paid time, status, and attention flags", async () => {
    const order = makeStateOrder("delivered", {
      id: "order-detail-payment-surfaces",
      title: "سفارش نمایش پرداخت‌ها",
    });
    const revision = makeRevisionWithStatus(order.id, "submitted", {
      id: "revision-detail-payment-surfaces",
      contentText: "متن درخواست بازنگری نمایش پرداخت‌ها",
      feeRequired: true,
    });

    const depositPaidAt = new Date("2026-06-10T21:30:00.000Z");
    const finalPaidAt = new Date("2026-06-12T08:15:00.000Z");
    const feePaidAt = new Date("2026-06-13T15:45:00.000Z");
    const refundedPaidAt = new Date("2026-06-09T10:00:00.000Z");
    const latePaidAt = new Date("2026-06-14T18:20:00.000Z");
    const mismatchPaidAt = new Date("2026-06-15T05:10:00.000Z");

    const deposit = makePayment({
      id: "payment-surface-deposit",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-surface-deposit",
      providerPaymentChargeId: "provider-surface-deposit",
      telegramUserId: "telegram-user-deposit",
      paidAt: depositPaidAt,
      appliedAt: depositPaidAt,
      refundedAt: null,
    });
    const finalPayment = makePayment({
      id: "payment-surface-final",
      orderId: order.id,
      purpose: "final_payment",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-surface-final",
      providerPaymentChargeId: "provider-surface-final",
      telegramUserId: "telegram-user-final",
      paidAt: finalPaidAt,
      appliedAt: finalPaidAt,
      refundedAt: null,
    });
    const revisionFee = makePayment({
      id: "payment-surface-fee",
      orderId: order.id,
      revisionRequestId: revision.id,
      purpose: "revision_fee",
      amountStars: 100,
      telegramPaymentChargeId: "tg-charge-surface-fee",
      providerPaymentChargeId: "provider-surface-fee",
      telegramUserId: "telegram-user-fee",
      paidAt: feePaidAt,
      appliedAt: feePaidAt,
      refundedAt: null,
    });
    const refunded = makePayment({
      id: "payment-surface-refunded",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-surface-refunded",
      providerPaymentChargeId: "provider-surface-refunded",
      telegramUserId: "telegram-user-refunded",
      paidAt: refundedPaidAt,
      appliedAt: refundedPaidAt,
      refundedAt: LATER,
    });
    const late = makePayment({
      id: "payment-surface-late",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-charge-surface-late",
      providerPaymentChargeId: "provider-surface-late",
      telegramUserId: "telegram-user-late",
      paidAt: latePaidAt,
      appliedAt: null,
      refundedAt: null,
    });
    const mismatch = makePayment({
      id: "payment-surface-mismatch",
      orderId: order.id,
      purpose: "final_payment",
      amountStars: 399,
      telegramPaymentChargeId: "tg-charge-surface-mismatch",
      providerPaymentChargeId: "provider-surface-mismatch",
      telegramUserId: "telegram-user-mismatch",
      paidAt: mismatchPaidAt,
      appliedAt: null,
      refundedAt: null,
    });
    const payments = [deposit, finalPayment, revisionFee, refunded, late, mismatch];

    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
      payments,
    });
    seedRevision(world, revision);

    const response = await getWithSession(
      world.app,
      `/manager/orders/${order.id}`,
      login.rawSessionToken,
    );

    expect(response.statusCode).toBe(200);
    for (const payment of payments) {
      expect(response.body).toContain(payment.telegramPaymentChargeId);
    }

    const depositItem = paymentItem(response.body, deposit.telegramPaymentChargeId);
    expect(depositItem).toContain("پیش‌پرداخت");
    expect(depositItem).toContain("۴۰۰");
    expect(depositItem).not.toContain("400");
    expect(depositItem).toContain("telegram-user-deposit");
    expect(depositItem).toContain(jalali(depositPaidAt));
    expect(depositItem).toMatch(APPLIED_STATUS);
    expect(depositItem).not.toMatch(ATTENTION_FLAG);

    const finalItem = paymentItem(response.body, finalPayment.telegramPaymentChargeId);
    expect(finalItem).toContain("تسویه");
    expect(finalItem).not.toContain("تسویه نهایی");
    expect(finalItem).toContain("۴۰۰");
    expect(finalItem).not.toContain("400");
    expect(finalItem).toContain("telegram-user-final");
    expect(finalItem).toContain(jalali(finalPaidAt));
    expect(finalItem).toMatch(APPLIED_STATUS);
    expect(finalItem).not.toMatch(ATTENTION_FLAG);

    const feeItem = paymentItem(response.body, revisionFee.telegramPaymentChargeId);
    expect(feeItem).toContain("هزینهٔ بازنگری");
    expect(feeItem).toContain("۱۰۰");
    expect(feeItem).not.toContain("100");
    expect(feeItem).toContain("telegram-user-fee");
    expect(feeItem).toContain(jalali(feePaidAt));
    expect(feeItem).toMatch(APPLIED_STATUS);
    expect(feeItem).not.toMatch(ATTENTION_FLAG);

    const refundedItem = paymentItem(response.body, refunded.telegramPaymentChargeId);
    expect(refundedItem).toContain("پیش‌پرداخت");
    expect(refundedItem).toContain("telegram-user-refunded");
    expect(refundedItem).toContain(jalali(refundedPaidAt));
    expect(refundedItem).toMatch(REFUNDED_STATUS);

    const lateItem = paymentItem(response.body, late.telegramPaymentChargeId);
    expect(lateItem).toContain("پیش‌پرداخت");
    expect(lateItem).toContain("۴۰۰");
    expect(lateItem).not.toContain("400");
    expect(lateItem).toContain("telegram-user-late");
    expect(lateItem).toContain(jalali(latePaidAt));
    expect(lateItem).toMatch(UNATTACHED_STATUS);
    expect(lateItem).toMatch(ATTENTION_FLAG);

    const mismatchItem = paymentItem(response.body, mismatch.telegramPaymentChargeId);
    expect(mismatchItem).toContain("تسویه");
    expect(mismatchItem).not.toContain("تسویه نهایی");
    expect(mismatchItem).toContain("۳۹۹");
    expect(mismatchItem).not.toContain("399");
    expect(mismatchItem).toContain("telegram-user-mismatch");
    expect(mismatchItem).toContain(jalali(mismatchPaidAt));
    expect(mismatchItem).toMatch(UNATTACHED_STATUS);
    expect(mismatchItem).toMatch(ATTENTION_FLAG);
  });
});
