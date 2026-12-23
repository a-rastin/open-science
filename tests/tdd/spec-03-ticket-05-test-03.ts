import { describe, expect, it } from "vitest";
import {
  CHAT,
  CUSTOMER_PHONE,
  NOW,
  USER_ID,
  cancelOrderAsManager,
  createWorld,
  makeStateOrder,
  preCheckoutUpdate,
} from "./spec-03-ticket-05-harness";

describe("spec-03-ticket-05 pre-checkout after cancellation", () => {
  it("accepts a pending Deposit invoice on a complete Draft, then rejects it with a Persian reason once the Order is cancelled", async () => {
    const draft = makeStateOrder("draft", { id: "precheckout-deposit-draft" });
    const world = createWorld({ initialNow: NOW, orders: [draft] });
    world.customers.bind(CHAT, USER_ID, CUSTOMER_PHONE);
    const invoice = await world.payments.createInvoice({
      id: "invoice-deposit-pending",
      target: { orderId: draft.id, purpose: "deposit" },
      amountStars: draft.depositStars,
      link: "https://t.me/$invoice-deposit-pending",
      payload: "os:invoice:invoice-deposit-pending",
    });

    await world.operations.handleUpdate(
      preCheckoutUpdate(world, {
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-deposit-before",
      }),
    );
    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({ ok: true });

    await cancelOrderAsManager(world, draft.id);
    const paymentsBefore = world.paymentsRepository.snapshot();

    await world.operations.handleUpdate(
      preCheckoutUpdate(world, {
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-deposit-after",
      }),
    );

    const answer = world.gateway.preCheckoutAnswers.at(-1);
    expect(answer).toMatchObject({
      preCheckoutQueryId: "pcq-deposit-after",
      ok: false,
    });
    expect(answer.errorMessage).toMatch(/[\u0600-\u06FF]/);
    expect(answer.errorMessage.length).toBeGreaterThan(0);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(invoice);
    expect((await world.orders.get(draft.id))?.state).toBe("cancelled");
  });

  it("accepts a pending Final Payment invoice while Awaiting Final Payment, then rejects it with a Persian reason once the Order is cancelled", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "precheckout-final-order",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    world.customers.bind(CHAT, USER_ID, CUSTOMER_PHONE);
    const invoice = await world.payments.createInvoice({
      id: "invoice-final-pending",
      target: { orderId: order.id, purpose: "final_payment" },
      amountStars: order.finalPaymentStars,
      link: "https://t.me/$invoice-final-pending",
      payload: "os:invoice:invoice-final-pending",
    });

    await world.operations.handleUpdate(
      preCheckoutUpdate(world, {
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-final-before",
      }),
    );
    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
      preCheckoutQueryId: "pcq-final-before",
      ok: true,
    });

    await cancelOrderAsManager(world, order.id);
    const paymentsBefore = world.paymentsRepository.snapshot();

    await world.operations.handleUpdate(
      preCheckoutUpdate(world, {
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-final-after",
      }),
    );

    const answer = world.gateway.preCheckoutAnswers.at(-1);
    expect(answer).toMatchObject({
      preCheckoutQueryId: "pcq-final-after",
      ok: false,
    });
    expect(answer.errorMessage).toMatch(/[\u0600-\u06FF]/);
    expect(answer.errorMessage.length).toBeGreaterThan(0);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(invoice);
    expect((await world.orders.get(order.id))?.state).toBe("cancelled");
  });
});
