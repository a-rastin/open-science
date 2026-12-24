import { describe, expect, it } from "vitest";
import {
  NOW,
  allUrlButtons,
  bindCustomer,
  createTicket04World,
  invoiceEnsureJobs,
  invoiceLinkPayloads,
  invoicesFor,
  makeQuotedDraft,
  runDueJobs,
  sendCallback,
  uuid,
} from "./spec-08-ticket-04-harness";

async function pendingDepositJob(
  world: ReturnType<typeof createTicket04World>,
  orderId: string,
) {
  world.gateway.failNextInvoiceLink("initial Telegram outage");
  await sendCallback(world, "order:deposit:" + orderId);
  const job = invoiceEnsureJobs(world, orderId)[0];
  expect(job).toBeTruthy();
  expect(job.status).toBe("pending");
  return job;
}

describe("spec-08-ticket-04 invoice job coalescing and backoff", () => {
  it("coalesces repeated pending requests into one invoice.ensure job without committing an invoice until a successful attempt", async () => {
    const order = makeQuotedDraft({
      id: uuid(4501),
      customerPhone: "+989120004501",
    });
    const world = createTicket04World({ orders: [order] });
    bindCustomer(world, order);

    world.gateway.failNextInvoiceLink("first outage");
    await sendCallback(world, "order:deposit:" + order.id);
    world.gateway.failNextInvoiceLink("second outage");
    await sendCallback(world, "order:deposit:" + order.id);
    world.gateway.failNextInvoiceLink("third outage");
    await sendCallback(world, "order:deposit:" + order.id);

    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(1);
    expect(world.scheduler.jobs).toHaveLength(1);
    expect(invoicesFor(world, order.id)).toEqual([]);

    await runDueJobs(world, new Date(NOW.getTime() + 120_000));
    expect(invoicesFor(world, order.id)).toHaveLength(1);
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(1);
  });

  it("retries eight attempts with exponential backoff from five seconds and leaves the exhausted job failed", async () => {
    const order = makeQuotedDraft({
      id: uuid(4502),
      customerPhone: "+989120004502",
    });
    const world = createTicket04World({ orders: [order] });
    bindCustomer(world, order);
    const job = await pendingDepositJob(world, order.id);
    expect(job).toMatchObject({
      kind: "invoice.ensure",
      maxAttempts: 8,
      backoffMs: 5_000,
      attempts: 0,
    });

    for (let index = 0; index < 8; index += 1) {
      world.gateway.failNextInvoiceLink("Telegram unavailable", {
        errorCode: 500,
      });
    }

    const expectedDelays = [
      5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 320_000,
    ];
    let now = new Date(job.runAt);
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      expect(await runDueJobs(world, now)).toBe(1);
      expect(job.attempts).toBe(attempt);
      expect(job.lastError).toContain("Telegram unavailable");
      if (attempt < 8) {
        expect(job.status).toBe("pending");
        expect(new Date(job.runAt).getTime()).toBe(
          now.getTime() + expectedDelays[attempt - 1],
        );
        now = new Date(job.runAt);
      } else {
        expect(job.status).toBe("failed");
        expect(job.attempts).toBe(8);
      }
    }

    expect(job.status).toBe("failed");
    expect(invoicesFor(world, order.id)).toEqual([]);
    expect(allUrlButtons(world.gateway.messages)).toEqual([]);

    const later = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    expect(await runDueJobs(world, later)).toBe(0);
    expect(job.attempts).toBe(8);
  });

  it("honors Telegram retry_after instead of the exponential delay", async () => {
    const order = makeQuotedDraft({
      id: uuid(4503),
      customerPhone: "+989120004503",
    });
    const world = createTicket04World({ orders: [order] });
    bindCustomer(world, order);
    const job = await pendingDepositJob(world, order.id);

    world.gateway.failNextInvoiceLink("Too Many Requests", {
      errorCode: 429,
      retryAfterSeconds: 120,
    });
    const now = new Date(job.runAt);
    expect(await runDueJobs(world, now)).toBe(1);
    expect(job.status).toBe("pending");
    expect(job.attempts).toBe(1);
    expect(job.lastError).toContain("Too Many Requests");
    expect(new Date(job.runAt).getTime()).toBe(now.getTime() + 120_000);

    const tooEarly = new Date(now.getTime() + 119_000);
    expect(await runDueJobs(world, tooEarly)).toBe(0);
    expect(job.attempts).toBe(1);

    const retryAt = new Date(now.getTime() + 120_000);
    expect(await runDueJobs(world, retryAt)).toBe(1);
    expect(job.attempts).toBe(2);
    expect(job.status).toBe("done");
    expect(job.lastError).toBeNull();
    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoiceLinkPayloads(world).every((payload) => payload === invoices[0].payload)).toBe(
      true,
    );
  });
});
