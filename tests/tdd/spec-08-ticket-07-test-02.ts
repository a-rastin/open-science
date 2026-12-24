import { describe, expect, it } from "vitest";
import {
  JUST_BEYOND_WINDOW,
  combinedText,
  createDeliveredTicket07World,
  invoiceEnsureJobs,
  messagesSince,
  paymentMessagesForInvoice,
  revisionFeeInvoices,
  sendMessage,
  startRevisionIntake,
  urlButtons,
} from "./spec-08-ticket-07-harness";

function totalStars(prices: Array<{ amount: number }>): number {
  return prices.reduce((sum, price) => sum + price.amount, 0);
}

describe("spec-08-ticket-07 chargeable submission assessment", () => {
  it("freezes 125 with a shared pointer read just beyond the window and commits invoice.ensure with the frozen fee and payment action", async () => {
    const { world, order } = await createDeliveredTicket07World(7201, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    await world.publishPrices({ revisionFee: 125 });
    expect((await world.pricingRepository.getCurrent())?.revisionFee).toBe(125);

    const eventsMark = world.pricingRepository.events.length;
    await startRevisionIntake(world, order.id);
    const mark = world.gateway.messages.length;
    await sendMessage(world, "درخواست هزینه‌دار");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      status: "submitted",
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });

    const events = world.pricingRepository.events.slice(eventsMark);
    expect(events[0]).toBe("lockCurrentForShare");

    const jobs = invoiceEnsureJobs(world, request!.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "invoice.ensure",
      dedupeKey: "invoice:revision_fee:" + request!.id + ":ensure",
      maxAttempts: 8,
      backoffMs: 5_000,
    });
    expect(new Date(jobs[0].runAt).getTime()).toBeLessThanOrEqual(
      JUST_BEYOND_WINDOW.getTime(),
    );

    const invoices = revisionFeeInvoices(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: request!.id,
      purpose: "revision_fee",
      amountStars: 125,
      payload: "os:invoice:" + invoice.id,
      createdAt: JUST_BEYOND_WINDOW,
    });

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const linkCall = world.gateway.invoiceLinks[0];
    expect(linkCall.currency).toBe("XTR");
    expect(linkCall.payload).toBe(invoice.payload);
    expect(totalStars(linkCall.prices)).toBe(125);

    const paymentMessages = paymentMessagesForInvoice(world, invoice);
    expect(paymentMessages.length).toBeGreaterThanOrEqual(1);
    expect(paymentMessages[0].text).toContain("۱۲۵");
    expect(paymentMessages[0].text).not.toContain("۱۰۰");
    expect(
      urlButtons(paymentMessages).some(
        (button) => button.url === invoice.telegramInvoiceLink,
      ),
    ).toBe(true);

    const customerText = combinedText(messagesSince(world, mark));
    expect(customerText).toContain("۱۲۵");
    expect(customerText).not.toContain("۱۰۰");
  });

  it("rolls back a chargeable submission, its assessment, and work when scheduling invoice.ensure fails without calling Telegram", async () => {
    const { world, order } = await createDeliveredTicket07World(7202, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    await world.publishPrices({ revisionFee: 125 });
    await startRevisionIntake(world, order.id);
    world.scheduler.failNextSchedule = true;
    const mark = world.gateway.messages.length;

    let thrown: unknown = null;
    try {
      await sendMessage(world, "درخواست هزینه‌دار");
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeTruthy();
    expect(await world.revisions.findActiveForOrder(order.id)).toBeNull();
    expect(world.revisionsRepository.allRequests()).toEqual([]);
    expect(revisionFeeInvoices(world, order.id)).toEqual([]);
    expect(
      world.scheduler.jobs.filter((job: any) => job.kind === "invoice.ensure"),
    ).toEqual([]);
    expect(world.gateway.invoiceLinks).toEqual([]);
    expect(messagesSince(world, mark)).toEqual([]);
  });

  it("returns PRICING_UNAVAILABLE for a new assessment with a missing pointer without committing request or work", async () => {
    const { world, order } = await createDeliveredTicket07World(7203, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    world.removePricingPointer();
    await startRevisionIntake(world, order.id);
    const mark = world.gateway.messages.length;

    let thrown: unknown = null;
    try {
      await sendMessage(world, "درخواست هزینه‌دار");
    } catch (error) {
      thrown = error;
    }

    const reply = combinedText(messagesSince(world, mark));
    expect(reply).toContain("قیمت‌ها در دسترس نیستند.");
    expect(await world.revisions.findActiveForOrder(order.id)).toBeNull();
    expect(revisionFeeInvoices(world, order.id)).toEqual([]);
    expect(
      world.scheduler.jobs.filter((job: any) => job.kind === "invoice.ensure"),
    ).toEqual([]);
    expect(world.gateway.invoiceLinks).toEqual([]);
    if (thrown) expect((thrown as any).code).toBe("PRICING_UNAVAILABLE");
  });
});
