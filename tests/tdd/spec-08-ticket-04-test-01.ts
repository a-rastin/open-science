import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  NOW,
  allUrlButtons,
  bindCustomer,
  createTicket04World,
  invoiceEnsureJobs,
  invoicesFor,
  makeUnquotedRushDraft,
  sendCallback,
  uuid,
} from "./spec-08-ticket-04-harness";

describe("spec-08-ticket-04 durable Deposit invoice work", () => {
  it("commits invoice.ensure alongside the frozen Deposit, attempts immediately after commit, and enqueues one XTR link request", async () => {
    const order = makeUnquotedRushDraft({
      id: uuid(4101),
      customerPhone: "+989120004101",
    });
    const world = createTicket04World({ orders: [order] });
    bindCustomer(world, order);
    const offerId = uuid(9411);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: order.id,
      offerId,
      offerVersion: 1,
    });

    await sendCallback(world, `rush:${offerId}:no`);

    const frozen = await world.orders.get(order.id);
    expect(frozen).toMatchObject({
      id: order.id,
      state: "draft",
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });

    const jobs = invoiceEnsureJobs(world, order.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "invoice.ensure",
      dedupeKey: "invoice:deposit:" + order.id + ":ensure",
      maxAttempts: 8,
      backoffMs: 5_000,
    });
    expect(new Date(jobs[0].runAt).getTime()).toBeLessThanOrEqual(NOW.getTime());

    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 400,
      payload: "os:invoice:" + invoice.id,
    });
    expect(invoice.telegramInvoiceLink).toMatch(/^https:/);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const linkCall = world.gateway.invoiceLinks[0];
    expect(linkCall.currency).toBe("XTR");
    expect(linkCall.payload).toBe(invoice.payload);
    expect(
      linkCall.prices.reduce(
        (sum: number, price: any) => sum + price.amount,
        0,
      ),
    ).toBe(400);

    expect(
      allUrlButtons(world.gateway.messages).every(
        (button) => button.url === invoice.telegramInvoiceLink,
      ),
    ).toBe(true);
  });

  it("rolls back the frozen Deposit, the scheduled job, and any external invoice call when the scheduling transaction fails", async () => {
    const order = makeUnquotedRushDraft({
      id: uuid(4102),
      customerPhone: "+989120004102",
    });
    const world = createTicket04World({ orders: [order] });
    bindCustomer(world, order);
    const offerId = uuid(9412);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: order.id,
      offerId,
      offerVersion: 1,
    });
    world.scheduler.failNextSchedule = true;

    await expect(sendCallback(world, `rush:${offerId}:yes`)).rejects.toBeInstanceOf(Error);

    const after = await world.orders.get(order.id);
    expect(after).toEqual(order);
    expect(invoiceEnsureJobs(world, order.id)).toEqual([]);
    expect(invoicesFor(world, order.id)).toEqual([]);
    expect(world.gateway.invoiceLinks).toEqual([]);
    expect(allUrlButtons(world.gateway.messages)).toEqual([]);
  });
});
