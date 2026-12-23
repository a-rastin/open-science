import { afterEach, describe, expect, it } from "vitest";
import {
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  expectPersianMessage,
  finalPaymentSetup,
  makeFinalPayment,
  preCheckoutUpdate,
  worldSnapshots,
} from "./spec-04-ticket-03-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-03 Final Payment pre-checkout already-paid rejection", () => {
  it("rejects when an applied unrefunded Final Payment already exists for the Order, changes nothing, and names Final Payment in Persian", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-already-paid" });
    const applied = makeFinalPayment({
      id: "final-payment-applied",
      orderId: order.id,
      amountStars: order.finalPaymentStars,
      telegramPaymentChargeId: "tg-final-applied",
      appliedAt: NOW,
      refundedAt: null,
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
      payments: [applied],
    });
    bindOrderCustomer(world, order);
    const before = worldSnapshots(world);

    await world.operations.handleUpdate(
      preCheckoutUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-already-paid",
      }),
    );

    const answer = world.gateway.preCheckoutAnswers.at(-1);
    expect(answer).toMatchObject({
      preCheckoutQueryId: "pcq-already-paid",
      ok: false,
    });
    expectPersianMessage(answer.errorMessage);
    expect(answer.errorMessage).toMatch(/تسویه/);
    expect(answer.errorMessage).not.toMatch(/پیش‌پرداخت/);
    expect(worldSnapshots(world)).toEqual(before);
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_final_payment");
  });

  it("rejects an applied unrefunded Final Payment repeatedly with consistent answers and no state changes", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-already-paid-repeat" });
    const applied = makeFinalPayment({
      id: "final-payment-applied-repeat",
      orderId: order.id,
      amountStars: order.finalPaymentStars,
      telegramPaymentChargeId: "tg-final-applied-repeat",
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
      payments: [applied],
    });
    bindOrderCustomer(world, order);
    const before = worldSnapshots(world);

    for (const queryId of ["pcq-paid-1", "pcq-paid-2"]) {
      await world.operations.handleUpdate(
        preCheckoutUpdate({
          invoicePayload: invoice.payload,
          totalAmount: invoice.amountStars,
          preCheckoutQueryId: queryId,
        }),
      );
    }

    const answers = world.gateway.preCheckoutAnswers;
    expect(answers).toHaveLength(2);
    expect(answers[0]).toMatchObject({ preCheckoutQueryId: "pcq-paid-1", ok: false });
    expect(answers[1]).toMatchObject({ preCheckoutQueryId: "pcq-paid-2", ok: false });
    expect(answers[0].errorMessage).toBe(answers[1].errorMessage);
    expect(worldSnapshots(world)).toEqual(before);
  });

  it("does not treat an applied unrefunded Deposit Payment as an applied Final Payment", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-deposit-applied" });
    const deposit = makeFinalPayment({
      id: "deposit-applied",
      orderId: order.id,
      purpose: "deposit",
      amountStars: order.depositStars,
      telegramPaymentChargeId: "tg-deposit-applied",
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
      payments: [deposit],
    });
    bindOrderCustomer(world, order);

    await world.operations.handleUpdate(
      preCheckoutUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-deposit-applied",
      }),
    );

    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
      preCheckoutQueryId: "pcq-deposit-applied",
      ok: true,
    });
  });
});
