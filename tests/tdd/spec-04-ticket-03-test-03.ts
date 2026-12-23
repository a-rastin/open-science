import { afterEach, describe, expect, it } from "vitest";
import {
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  expectPersianMessage,
  finalPaymentSetup,
  makeInvoice,
  makeStateOrder,
  preCheckoutUpdate,
  worldSnapshots,
} from "./spec-04-ticket-03-harness";

afterEach(cleanupCreatedTempDirs);

async function expectRejected(
  world: ReturnType<typeof createWorld>,
  input: Parameters<typeof preCheckoutUpdate>[0],
) {
  const before = worldSnapshots(world);
  await world.operations.handleUpdate(preCheckoutUpdate(input));
  const answer = world.gateway.preCheckoutAnswers.at(-1);
  expect(answer).toMatchObject({
    preCheckoutQueryId: input.preCheckoutQueryId ?? "pcq-1",
    ok: false,
  });
  expectPersianMessage(answer.errorMessage);
  expect(worldSnapshots(world)).toEqual(before);
  return answer;
}

describe("spec-04-ticket-03 Final Payment pre-checkout amount, currency, and Order state rejections", () => {
  it("rejects a mismatched or non-whole Stars amount with a Persian reason and no state changes", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-amount-mismatch" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    bindOrderCustomer(world, order);

    for (const [index, totalAmount] of [
      invoice.amountStars + 1,
      invoice.amountStars - 1,
      0,
      invoice.amountStars + 0.5,
    ].entries()) {
      await expectRejected(world, {
        invoicePayload: invoice.payload,
        totalAmount,
        preCheckoutQueryId: `pcq-amount-mismatch-${index}`,
      });
    }
  });

  it("rejects a non-XTR currency with a Persian reason and no state changes", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-currency-mismatch" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    bindOrderCustomer(world, order);

    for (const [index, currency] of ["USD", "xtr", "EUR"].entries()) {
      await expectRejected(world, {
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        currency,
        preCheckoutQueryId: `pcq-currency-mismatch-${index}`,
      });
    }
  });

  const nonAwaitingStates = [
    "draft",
    "awaiting_acceptance",
    "in_progress",
    "delivered",
    "in_revision",
    "cancelled",
  ] as const;

  for (const state of nonAwaitingStates) {
    it(`rejects a Final Payment invoice while the Order is ${state} with a Persian reason and no state changes`, async () => {
      const order = makeStateOrder(state, { id: `order-state-${state}` });
      const invoice = makeInvoice(order.id, {
        id: `invoice-${order.id}-final`,
        amountStars: order.finalPaymentStars,
        payload: `os:invoice:invoice-${order.id}-final`,
      });
      const world = createWorld({
        initialNow: NOW,
        orders: [order],
        invoices: [invoice],
      });
      bindOrderCustomer(world, order);

      await expectRejected(world, {
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: `pcq-state-${state}`,
      });
      expect((await world.orders.get(order.id))?.state).toBe(state);
      expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(invoice);
    });
  }

  it("makes a pending Final Payment invoice unpayable after the Order is cancelled", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-cancelled-pending" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    bindOrderCustomer(world, order);

    await world.operations.handleUpdate(
      preCheckoutUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-before-cancel",
      }),
    );
    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
      preCheckoutQueryId: "pcq-before-cancel",
      ok: true,
    });

    await world.operations.cancelOrder(order.id);
    const afterCancel = worldSnapshots(world);

    await expectRejected(world, {
      invoicePayload: invoice.payload,
      totalAmount: invoice.amountStars,
      preCheckoutQueryId: "pcq-after-cancel",
    });

    expect(worldSnapshots(world)).toEqual(afterCancel);
    expect((await world.orders.get(order.id))?.state).toBe("cancelled");
    expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(invoice);
  });
});
