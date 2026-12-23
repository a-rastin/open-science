import { describe, expect, it } from "vitest";
import {
  NOW,
  bindCustomer,
  completeDraftOrder,
  createRefundWorld,
  feePaymentMessagesFor,
  makeStateOrder,
  revisionFeeInvoicesFor,
  sendCustomerCallback,
  setupRefundedRevisionFeeWorld,
} from "./spec-06-ticket-03-harness";

describe("spec-06-ticket-03 customer payment actions reuse invoices without duplicates", () => {
  it("resends the Deposit invoice on repeated actions without creating another invoice or Payment row", async () => {
    const order = completeDraftOrder("order-t03-bot-deposit");
    const world = createRefundWorld({
      initialNow: NOW,
      orders: [order],
    });
    bindCustomer(world, order);

    await sendCustomerCallback(world, `order:deposit:${order.id}`);
    const invoice = await world.payments.getInvoiceForTarget({
      orderId: order.id,
      purpose: "deposit",
    });
    expect(invoice).toBeTruthy();
    await sendCustomerCallback(world, `order:deposit:${order.id}`);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const invoices = world.paymentsRepository.invoicesForOrder(order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      id: invoice!.id,
      purpose: "deposit",
      amountStars: 400,
      payload: invoice!.payload,
      telegramInvoiceLink: invoice!.telegramInvoiceLink,
    });
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
    const messages = feePaymentMessagesFor(world, invoice!);
    expect(messages).toHaveLength(2);
    expect(new Set(messages.map((message) => message.chatId))).toEqual(
      new Set([messages[0].chatId]),
    );
  });

  it("ensures and resends the stored Final Payment invoice without duplicate invoices or Payment rows", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "order-t03-bot-final",
      title: "سفارش تسویهٔ نهایی پیام‌رسان",
    });
    const world = createRefundWorld({
      initialNow: NOW,
      orders: [order],
    });
    bindCustomer(world, order);
    const stored = await world.payments.createInvoice({
      id: "invoice-t03-bot-final",
      target: { orderId: order.id, purpose: "final_payment" },
      amountStars: 400,
      link: "https://t.me/$invoice-t03-bot-final",
      payload: "os:invoice:invoice-t03-bot-final",
    });

    await sendCustomerCallback(world, `order:final:${order.id}`);
    await sendCustomerCallback(world, `order:final:${order.id}`);

    expect(world.gateway.invoiceLinks).toHaveLength(0);
    const invoices = world.paymentsRepository.invoicesForOrder(order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      id: stored.id,
      payload: stored.payload,
      telegramInvoiceLink: stored.telegramInvoiceLink,
    });
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
    const messages = feePaymentMessagesFor(world, stored);
    expect(messages).toHaveLength(2);
  });

  it("reuses the same Revision Fee invoice and message on the pay action after a refund without creating duplicate invoice or Payment rows", async () => {
    const { world, order, revision, invoice, refundedPayment } =
      await setupRefundedRevisionFeeWorld("bot-revision-fee-refund");
    const messagesBefore = feePaymentMessagesFor(world, invoice).length;
    const invoiceLinksBefore = world.gateway.invoiceLinks.length;

    await sendCustomerCallback(world, `revision:pay:${revision.id}`);

    const messages = feePaymentMessagesFor(world, invoice);
    expect(messages.length).toBeGreaterThan(messagesBefore);
    expect(world.gateway.invoiceLinks.length).toBe(invoiceLinksBefore);
    const invoices = revisionFeeInvoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      id: invoice.id,
      payload: invoice.payload,
      telegramInvoiceLink: invoice.telegramInvoiceLink,
    });
    expect(await world.payments.listForOrder(order.id)).toEqual([
      refundedPayment,
    ]);
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: revision.id,
      }),
    ).toBeNull();
  });
});
