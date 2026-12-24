import { describe, expect, it } from "vitest";
import {
  NOW,
  bindCustomer,
  createTicket04World,
  invoiceEnsureJobs,
  invoiceLinkAmounts,
  invoiceLinkPayloads,
  invoicesFor,
  makeQuotedDraft,
  paymentMessagesFor,
  removePricingPointer,
  restartOperations,
  runDueJobs,
  sendCallback,
  uuid,
} from "./spec-08-ticket-04-harness";

describe("spec-08-ticket-04 Deposit link recovery", () => {
  it("loses a reply, restarts without the pricing pointer, retries with the same stable payload, and commits one winning invoice from the frozen Order amount", async () => {
    const order = makeQuotedDraft({
      id: uuid(4201),
      customerPhone: "+989120004201",
      title: "عنوان بازیابی",
    });
    const world = createTicket04World({ orders: [order] });
    bindCustomer(world, order);
    removePricingPointer(world);
    world.gateway.loseNextInvoiceLink();

    await sendCallback(world, "order:deposit:" + order.id);

    expect(world.pricingRepository.currentVersion).toBeNull();
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect(world.gateway.invoiceLinks[0].currency).toBe("XTR");
    expect(invoiceLinkAmounts(world)).toEqual([400]);
    expect(invoiceLinkPayloads(world)[0]).toMatch(
      /^os:invoice:[0-9a-f-]{36}$/,
    );
    expect(invoicesFor(world, order.id)).toEqual([]);
    const job = invoiceEnsureJobs(world, order.id)[0];
    expect(job).toBeTruthy();
    expect(job.status).toBe("pending");

    restartOperations(world);
    const retryAt = new Date(
      Math.max(NOW.getTime(), new Date(job.runAt).getTime()),
    );
    world.clock.set(retryAt);
    const ran = await runDueJobs(world, retryAt);
    expect(ran).toBeGreaterThanOrEqual(1);

    expect(world.gateway.invoiceLinks).toHaveLength(2);
    expect(invoiceLinkPayloads(world)[1]).toBe(invoiceLinkPayloads(world)[0]);
    expect(invoiceLinkAmounts(world)).toEqual([400, 400]);

    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 400,
      payload: invoiceLinkPayloads(world)[0],
    });
    expect(invoice.telegramInvoiceLink).toBe(
      "https://t.me/$invoice-" + world.gateway.invoiceLinks.length,
    );

    await runDueJobs(
      world,
      new Date(retryAt.getTime() + 60_000),
    );
    const delivered = paymentMessagesFor(world, invoice);
    expect(delivered.length).toBeGreaterThanOrEqual(1);
    expect(invoicesFor(world, order.id)).toHaveLength(1);
  });
});
