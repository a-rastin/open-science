import { describe, expect, it } from "vitest";
import {
  NOW,
  bindCustomer,
  createTicket04World,
  invoiceEnsureJobs,
  invoiceLinkPayloads,
  invoicesFor,
  makeQuotedDraft,
  messagesWithUrl,
  paymentMessagesFor,
  runDueJobs,
  sendCallback,
  uuid,
} from "./spec-08-ticket-04-harness";

describe("spec-08-ticket-04 racing invoice workers", () => {
  it("inserts or reads one unique winning invoice for purpose and target and never sends the losing link", async () => {
    const order = makeQuotedDraft({
      id: uuid(4301),
      customerPhone: "+989120004301",
    });
    const world = createTicket04World({
      orders: [order],
      concurrentTransactions: true,
    });
    bindCustomer(world, order);
    world.gateway.failNextInvoiceLink("initial transient outage");

    await sendCallback(world, "order:deposit:" + order.id);

    const job = invoiceEnsureJobs(world, order.id)[0];
    expect(job).toBeTruthy();
    expect(world.gateway.invoiceLinks).toHaveLength(1);

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    world.gateway.invoiceLinkGate = gate;

    const first = world.operations.handleJob(job);
    const second = world.operations.handleJob(job);
    await world.gateway.waitForInvoiceLinkAttempts(3);
    release();
    world.gateway.invoiceLinkGate = null;

    const results = await Promise.allSettled([first, second]);
    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "fulfilled",
    ]);

    expect(world.gateway.invoiceLinks).toHaveLength(3);
    expect(new Set(invoiceLinkPayloads(world)).size).toBe(1);

    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice.payload).toBe(invoiceLinkPayloads(world)[0]);

    const raceLinks = [
      "https://t.me/$invoice-2",
      "https://t.me/$invoice-3",
    ];
    expect(raceLinks).toContain(invoice.telegramInvoiceLink);
    const losingLink = raceLinks.find(
      (link) => link !== invoice.telegramInvoiceLink,
    )!;
    expect(JSON.stringify(world.scheduler.jobs)).not.toContain(losingLink);
    expect(JSON.stringify(world.gateway.messages)).not.toContain(losingLink);

    await runDueJobs(world, new Date(NOW.getTime() + 60_000));

    expect(world.gateway.invoiceLinks).toHaveLength(3);
    expect(invoicesFor(world, order.id)).toHaveLength(1);
    expect(messagesWithUrl(world, losingLink)).toEqual([]);
    expect(paymentMessagesFor(world, invoice).length).toBeGreaterThanOrEqual(1);
  });
});
