import { describe, expect, it } from "vitest";
import {
  NOW,
  bindCustomer,
  createTicket04World,
  invoiceEnsureJobs,
  invoicesFor,
  makeQuotedDraft,
  messageJobsForInvoiceLink,
  paymentMessagesFor,
  runDueJobs,
  sendCallback,
  uuid,
} from "./spec-08-ticket-04-harness";

describe("spec-08-ticket-04 explicit retry and deliberate resend", () => {
  it("allows explicit retry after exhaustion and gives a deliberate Order-detail resend a fresh message key without another invoice", async () => {
    const order = makeQuotedDraft({
      id: uuid(4601),
      customerPhone: "+989120004601",
    });
    const world = createTicket04World({ orders: [order] });
    bindCustomer(world, order);

    world.gateway.failNextInvoiceLink("initial outage");
    await sendCallback(world, "order:deposit:" + order.id);
    const job = invoiceEnsureJobs(world, order.id)[0];
    expect(job).toBeTruthy();

    for (let index = 0; index < 8; index += 1) {
      world.gateway.failNextInvoiceLink("Telegram unavailable", {
        errorCode: 500,
      });
    }
    let now = new Date(job.runAt);
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      expect(await runDueJobs(world, now)).toBe(1);
      if (attempt < 8) now = new Date(job.runAt);
    }
    expect(job.status).toBe("failed");
    expect(invoicesFor(world, order.id)).toEqual([]);

    // Explicit retry from the Order detail payment action after exhaustion.
    await sendCallback(world, "order:deposit:" + order.id);
    await runDueJobs(world, new Date(now.getTime() + 60_000));

    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      payload: "os:invoice:" + invoice.id,
    });

    const jobsBeforeResend = messageJobsForInvoiceLink(
      world,
      invoice.telegramInvoiceLink,
    );
    const priorKeys = new Set(
      jobsBeforeResend.map((candidate: any) => candidate.dedupeKey),
    );
    const linkAttemptsBeforeResend = world.gateway.invoiceLinks.length;

    // Deliberate resend while the invoice already exists.
    await sendCallback(world, "order:deposit:" + order.id);
    await runDueJobs(world, new Date(now.getTime() + 120_000));

    expect(invoicesFor(world, order.id)).toHaveLength(1);
    expect(invoicesFor(world, order.id)[0]).toEqual(invoice);
    expect(world.gateway.invoiceLinks.length).toBe(linkAttemptsBeforeResend);

    const jobsAfterResend = messageJobsForInvoiceLink(
      world,
      invoice.telegramInvoiceLink,
    );
    const freshJobs = jobsAfterResend.filter(
      (candidate: any) => !priorKeys.has(candidate.dedupeKey),
    );
    expect(freshJobs.length).toBeGreaterThanOrEqual(1);
    expect(freshJobs[0]).toMatchObject({
      kind: "telegram.send_message",
      maxAttempts: 8,
      backoffMs: 5_000,
    });

    expect(paymentMessagesFor(world, invoice).length).toBeGreaterThanOrEqual(1);
    expect(invoicesFor(world, order.id)).toHaveLength(1);
  });
});
