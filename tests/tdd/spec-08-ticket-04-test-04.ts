import { describe, expect, it } from "vitest";
import {
  NOW,
  allUrlButtons,
  bindCustomer,
  createTicket04World,
  invoiceEnsureJobs,
  invoicesFor,
  makeQuotedDraft,
  messagesWithUrl,
  paymentMessagesFor,
  runDueJobs,
  sendCallback,
  sendSuccessfulPayment,
  uuid,
} from "./spec-08-ticket-04-harness";

describe("spec-08-ticket-04 obsolete Deposit work", () => {
  it("suppresses an invoice and payment message when the Draft is cancelled while the link request is in flight", async () => {
    const order = makeQuotedDraft({
      id: uuid(4401),
      customerPhone: "+989120004401",
    });
    const world = createTicket04World({
      orders: [order],
      concurrentTransactions: true,
    });
    bindCustomer(world, order);

    let release!: () => void;
    world.gateway.invoiceLinkGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const request = sendCallback(world, "order:deposit:" + order.id);
    await world.gateway.waitForInvoiceLinkAttempts(1);
    await world.operations.cancelOrder(order.id);
    expect((await world.orders.get(order.id))?.state).toBe("cancelled");

    release();
    world.gateway.invoiceLinkGate = null;
    await request;

    expect(invoicesFor(world, order.id)).toEqual([]);
    expect(allUrlButtons(world.gateway.messages)).toEqual([]);

    await runDueJobs(world, new Date(NOW.getTime() + 60_000));
    expect(invoicesFor(world, order.id)).toEqual([]);
    expect(allUrlButtons(world.gateway.messages)).toEqual([]);
  });

  it("suppresses a queued payment message when the Deposit is settled before the message is sent", async () => {
    const order = makeQuotedDraft({
      id: uuid(4402),
      customerPhone: "+989120004402",
    });
    const world = createTicket04World({ orders: [order] });
    bindCustomer(world, order);
    world.gateway.failNextInvoiceLink("initial outage");
    await sendCallback(world, "order:deposit:" + order.id);

    const job = invoiceEnsureJobs(world, order.id)[0];
    expect(job).toBeTruthy();
    await world.operations.handleJob(job);

    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];

    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 400,
      chargeId: "tg-deposit-settled-before-send",
      providerChargeId: "provider-deposit-settled-before-send",
    });
    expect((await world.orders.get(order.id))?.state).toBe(
      "awaiting_acceptance",
    );

    await runDueJobs(world, new Date(NOW.getTime() + 60_000));

    expect(messagesWithUrl(world, invoice.telegramInvoiceLink)).toEqual([]);
    expect(paymentMessagesFor(world, invoice)).toEqual([]);
    expect(invoicesFor(world, order.id)).toHaveLength(1);
  });
});
