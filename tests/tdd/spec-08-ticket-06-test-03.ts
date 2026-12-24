import { describe, expect, it } from "vitest";
import {
  FINAL_PAYMENT_LABEL,
  NOW_VALUE,
  READY_NOTICE_TEXT,
  bindCustomerToOrder,
  createTicket06World,
  finalPaymentActionFromMyOrders,
  invoiceEnsureJobs,
  invoicesFor,
  makeAwaitingFinalOrder,
  messageJobsForInvoiceLink,
  messagesSince,
  messagesWithUrl,
  readyNoticeMessages,
  runDueJobs,
  sendCallback,
  urlButtons,
  uuid,
} from "./spec-08-ticket-06-harness";

function makeFinalInvoice(orderId: string, overrides: Record<string, any> = {}) {
  const id = overrides.id ?? uuid(6300);
  return {
    id,
    orderId,
    revisionRequestId: null,
    purpose: "final_payment",
    amountStars: 475,
    payload: "os:invoice:" + id,
    telegramInvoiceLink: "https://t.me/$" + id,
    createdAt: NOW_VALUE,
    ...overrides,
  };
}

describe("spec-08-ticket-06 deliberate Customer retry from My Orders", () => {
  it("recovers missing Final Payment invoice work from My Orders without live Pricing", async () => {
    const order = makeAwaitingFinalOrder({
      id: uuid(6301),
      customerPhone: "+989120006301",
      title: "عنوان پیگیری",
    });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
    });
    bindCustomerToOrder(world, order);
    world.removePricingPointer();
    expect(world.pricingRepository.currentVersion).toBeNull();

    const action = await finalPaymentActionFromMyOrders(world, order.id);
    expect(action).toBe("order:final:" + order.id);
    const mark = world.gateway.messages.length;
    await sendCallback(world, action);

    const invoices = invoicesFor(world, order.id, "final_payment");
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "final_payment",
      amountStars: 475,
      payload: "os:invoice:" + invoice.id,
    });
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect(
      world.gateway.invoiceLinks[0].prices.reduce(
        (sum: number, price: any) => sum + price.amount,
        0,
      ),
    ).toBe(475);

    const jobs = invoiceEnsureJobs(world, order.id, "final_payment");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "invoice.ensure",
      dedupeKey: "invoice:final_payment:" + order.id + ":ensure",
    });

    const retryMessages = messagesSince(world, mark);
    expect(
      urlButtons(retryMessages).some(
        (button) => button.url === invoice.telegramInvoiceLink,
      ),
    ).toBe(true);
    expect(readyNoticeMessages(world).length).toBeLessThanOrEqual(1);
  });

  it("resends the winning Final Payment link with a fresh message key on each deliberate retry without another invoice", async () => {
    const order = makeAwaitingFinalOrder({
      id: uuid(6302),
      customerPhone: "+989120006302",
      title: "عنوان ارسال دوباره",
    });
    const existing = makeFinalInvoice(order.id, { id: uuid(6322) });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
      invoices: [existing],
    });
    bindCustomerToOrder(world, order);

    let priorKeys = new Set(
      messageJobsForInvoiceLink(world, existing.telegramInvoiceLink).map(
        (job: any) => job.dedupeKey,
      ),
    );

    for (let round = 1; round <= 2; round += 1) {
      const action = await finalPaymentActionFromMyOrders(world, order.id);
      const beforeKeys = new Set(priorKeys);
      const mark = world.gateway.messages.length;

      await sendCallback(world, action);

      expect(world.gateway.invoiceLinks).toEqual([]);
      const invoices = invoicesFor(world, order.id, "final_payment");
      expect(invoices).toEqual([existing]);

      const paymentButtons = urlButtons(messagesSince(world, mark)).filter(
        (button) => button.url === existing.telegramInvoiceLink,
      );
      expect(paymentButtons.length).toBeGreaterThanOrEqual(1);
      expect(paymentButtons[0]).toMatchObject({
        text: FINAL_PAYMENT_LABEL,
        url: existing.telegramInvoiceLink,
      });

      const allJobs = messageJobsForInvoiceLink(
        world,
        existing.telegramInvoiceLink,
      );
      const freshJobs = allJobs.filter(
        (job: any) => !beforeKeys.has(job.dedupeKey),
      );
      expect(freshJobs.length).toBeGreaterThanOrEqual(1);
      expect(freshJobs[freshJobs.length - 1]).toMatchObject({
        kind: "telegram.send_message",
        maxAttempts: 8,
        backoffMs: 5_000,
      });
      expect(
        messagesWithUrl(world, existing.telegramInvoiceLink).length,
      ).toBeGreaterThanOrEqual(1);

      for (const job of allJobs) priorKeys.add(job.dedupeKey);
      await runDueJobs(
        world,
        new Date(NOW_VALUE.getTime() + round * 60_000),
      );
      expect(invoicesFor(world, order.id, "final_payment")).toEqual([existing]);
      expect(world.gateway.invoiceLinks).toEqual([]);
      expect(readyNoticeMessages(world)).toEqual([]);
    }
  });
});
