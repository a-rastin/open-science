import { afterEach, describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  finalPaymentSetup,
  makeFinalPayment,
  preCheckoutUpdate,
  worldSnapshots,
} from "./spec-04-ticket-03-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-03 Final Payment pre-checkout approval", () => {
  it("answers ok for an existing Final Payment invoice on an Awaiting Final Payment Order with matching owner, amount, and XTR currency", async () => {
    const { order, invoice } = finalPaymentSetup();
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    bindOrderCustomer(world, order);
    const before = worldSnapshots(world);

    await world.operations.handleUpdate(
      preCheckoutUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        currency: "XTR",
        preCheckoutQueryId: "pcq-final-approved",
      }),
    );

    const answer = world.gateway.preCheckoutAnswers.at(-1);
    expect(answer).toMatchObject({
      preCheckoutQueryId: "pcq-final-approved",
      ok: true,
    });
    expect(answer.errorMessage).toBeUndefined();
    expect(worldSnapshots(world)).toEqual(before);
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_final_payment");
  });

  it("answers at least once for the exact invoice amount and keeps repeated queries consistent with no state changes", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-repeat-final" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    bindOrderCustomer(world, order);
    const before = worldSnapshots(world);

    for (const queryId of ["pcq-repeat-1", "pcq-repeat-2", "pcq-repeat-3"]) {
      await world.operations.handleUpdate(
        preCheckoutUpdate({
          invoicePayload: invoice.payload,
          totalAmount: invoice.amountStars,
          preCheckoutQueryId: queryId,
        }),
      );
      expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
        preCheckoutQueryId: queryId,
        ok: true,
      });
    }

    expect(world.gateway.preCheckoutAnswers).toHaveLength(3);
    expect(worldSnapshots(world)).toEqual(before);
  });

  it("allows a Final Payment when an earlier applied Final Payment for the same Order was refunded", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-refunded-final" });
    const refunded = makeFinalPayment({
      id: "final-payment-refunded",
      orderId: order.id,
      amountStars: order.finalPaymentStars,
      telegramPaymentChargeId: "tg-final-refunded",
      refundedAt: NOW,
      appliedAt: NOW,
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
      payments: [refunded],
    });
    bindOrderCustomer(world, order);
    const before = worldSnapshots(world);

    await world.operations.handleUpdate(
      preCheckoutUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-after-refund",
      }),
    );

    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
      preCheckoutQueryId: "pcq-after-refund",
      ok: true,
    });
    expect(worldSnapshots(world)).toEqual(before);
  });

  it("ignores an applied Final Payment belonging to a different Order", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-different-payment" });
    const otherPayment = makeFinalPayment({
      id: "final-payment-other-order",
      orderId: "some-other-order",
      telegramPaymentChargeId: "tg-final-other-order",
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
      payments: [otherPayment],
    });
    bindOrderCustomer(world, order);

    await world.operations.handleUpdate(
      preCheckoutUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-other-order-payment",
      }),
    );

    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
      preCheckoutQueryId: "pcq-other-order-payment",
      ok: true,
    });
  });

  it("accepts the querying Telegram user bound to the invoice Customer in the querying chat", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-bound-owner" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    world.customers.bind(CUSTOMER_CHAT, CUSTOMER_USER, order.customerPhone);

    await world.operations.handleUpdate(
      preCheckoutUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        chatId: CUSTOMER_CHAT,
        userId: CUSTOMER_USER,
        preCheckoutQueryId: "pcq-bound-owner",
      }),
    );

    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
      preCheckoutQueryId: "pcq-bound-owner",
      ok: true,
    });
  });
});
