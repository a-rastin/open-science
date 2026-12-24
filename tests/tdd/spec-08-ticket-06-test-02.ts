import { describe, expect, it } from "vitest";
import {
  FINAL_PAYMENT_LABEL,
  NOW_VALUE,
  READY_NOTICE_TEXT,
  bindCustomerToOrder,
  createTicket06World,
  invoiceEnsureJobs,
  invoicesFor,
  makeAwaitingFinalOrder,
  makeDeliverableRef,
  makeInProgressOrder,
  messageJobsForInvoiceLink,
  messagesSince,
  messagesWithUrl,
  readyNoticeMessages,
  runDueJobs,
  uploadOrderDeliverable,
  uuid,
} from "./spec-08-ticket-06-harness";

function makeFinalInvoice(orderId: string, overrides: Record<string, any> = {}) {
  const id = overrides.id ?? uuid(6200);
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

describe("spec-08-ticket-06 reusing Final Payment invoice work and eligibility", () => {
  it("reuses an existing Final Payment invoice on first readiness without another link and sends the ready notice with its action", async () => {
    const order = makeInProgressOrder({
      id: uuid(6201),
      customerPhone: "+989120006201",
    });
    const existing = makeFinalInvoice(order.id, { id: uuid(6221) });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
      invoices: [existing],
    });
    bindCustomerToOrder(world, order);

    await uploadOrderDeliverable(
      world,
      order.id,
      makeDeliverableRef({ fileId: "tg-existing-invoice-v1" }),
    );

    expect(world.gateway.invoiceLinks).toEqual([]);
    expect(invoicesFor(world, order.id, "final_payment")).toEqual([existing]);
    const jobs = invoiceEnsureJobs(world, order.id, "final_payment");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "invoice.ensure",
      dedupeKey: "invoice:final_payment:" + order.id + ":ensure",
    });

    const notices = readyNoticeMessages(world);
    expect(notices).toHaveLength(1);
    expect(notices[0].text).toContain(READY_NOTICE_TEXT);
    expect(
      messagesWithUrl(world, existing.telegramInvoiceLink).length,
    ).toBeGreaterThanOrEqual(1);
    const buttons = messagesWithUrl(world, existing.telegramInvoiceLink).flatMap(
      (message: any) => {
        const found: any[] = [];
        const visit = (value: any) => {
          if (!value || typeof value !== "object") return;
          if (Array.isArray(value)) {
            value.forEach(visit);
            return;
          }
          if (value.text === FINAL_PAYMENT_LABEL) found.push(value);
          Object.values(value).forEach(visit);
        };
        visit(message.replyMarkup);
        return found;
      },
    );
    expect(buttons.length).toBeGreaterThanOrEqual(1);
  });

  it("adds neither a new obligation nor another notice for a replacement upload while Awaiting Final Payment", async () => {
    const order = makeInProgressOrder({
      id: uuid(6202),
      customerPhone: "+989120006202",
    });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
    });
    bindCustomerToOrder(world, order);

    await uploadOrderDeliverable(
      world,
      order.id,
      makeDeliverableRef({ fileId: "tg-replace-v1" }),
    );
    const firstReadyAt = (await world.orders.get(order.id))?.readyAt;
    const invoicesBefore = invoicesFor(world, order.id, "final_payment");
    expect(invoicesBefore).toHaveLength(1);
    const invoice = invoicesBefore[0];
    const jobsBefore = invoiceEnsureJobs(world, order.id, "final_payment");
    const linksBefore = world.gateway.invoiceLinks.length;
    const messagesBefore = world.gateway.messages.length;
    const messageJobsBefore = messageJobsForInvoiceLink(
      world,
      invoice.telegramInvoiceLink,
    ).length;
    const readyNoticesBefore = readyNoticeMessages(world).length;
    expect(readyNoticesBefore).toBe(1);

    world.clock.set(new Date(NOW_VALUE.getTime() + 60_000));
    await uploadOrderDeliverable(
      world,
      order.id,
      makeDeliverableRef({ fileId: "tg-replace-v2", messageId: 2 }),
    );

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versions[1].deliveredAt).toBeNull();
    const after = await world.orders.get(order.id);
    expect(after).toMatchObject({
      id: order.id,
      state: "awaiting_final_payment",
      readyAt: firstReadyAt,
    });
    expect(invoicesFor(world, order.id, "final_payment")).toEqual(
      invoicesBefore,
    );
    expect(
      invoiceEnsureJobs(world, order.id, "final_payment").map(
        (job: any) => job.dedupeKey,
      ),
    ).toEqual(jobsBefore.map((job: any) => job.dedupeKey));
    expect(world.gateway.invoiceLinks).toHaveLength(linksBefore);
    expect(world.gateway.messages).toHaveLength(messagesBefore);
    expect(
      messageJobsForInvoiceLink(world, invoice.telegramInvoiceLink),
    ).toHaveLength(messageJobsBefore);
    expect(readyNoticeMessages(world)).toHaveLength(readyNoticesBefore);
  });

  it("suppresses the Final Payment invoice and ready notice when the Order is cancelled while the link request is in flight", async () => {
    const order = makeInProgressOrder({
      id: uuid(6203),
      customerPhone: "+989120006203",
    });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
      concurrentTransactions: true,
    });
    bindCustomerToOrder(world, order);

    let release!: () => void;
    world.gateway.invoiceLinkGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const upload = uploadOrderDeliverable(
      world,
      order.id,
      makeDeliverableRef({ fileId: "tg-cancel-in-flight-v1" }),
    );
    await world.gateway.waitForInvoiceLinkAttempts(1);
    await world.operations.cancelOrder(order.id);
    expect((await world.orders.get(order.id))?.state).toBe("cancelled");

    release();
    world.gateway.invoiceLinkGate = null;
    await upload.catch(() => undefined);

    expect(invoicesFor(world, order.id, "final_payment")).toEqual([]);
    expect(readyNoticeMessages(world)).toEqual([]);
    await runDueJobs(world, new Date(NOW_VALUE.getTime() + 60_000));
    expect(invoicesFor(world, order.id, "final_payment")).toEqual([]);
    expect(readyNoticeMessages(world)).toEqual([]);
    expect(
      world.gateway.messages.filter((message: any) =>
        JSON.stringify(message).includes("invoice-"),
      ),
    ).toEqual([]);
  });

  it("races competing Final Payment invoice workers to one winning invoice and never sends the losing link", async () => {
    const order = makeInProgressOrder({
      id: uuid(6204),
      customerPhone: "+989120006204",
    });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
      concurrentTransactions: true,
    });
    bindCustomerToOrder(world, order);
    world.gateway.failNextInvoiceLink("initial Telegram outage");

    await uploadOrderDeliverable(
      world,
      order.id,
      makeDeliverableRef({ fileId: "tg-race-v1" }),
    ).catch(() => undefined);
    expect((await world.orders.get(order.id))?.state).toBe(
      "awaiting_final_payment",
    );
    const job = invoiceEnsureJobs(world, order.id, "final_payment")[0];
    expect(job).toBeTruthy();
    expect(job.status).toBe("pending");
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
    const payloads = world.gateway.invoiceLinks.map(
      (input: any) => input.payload,
    );
    expect(new Set(payloads).size).toBe(1);

    const invoices = invoicesFor(world, order.id, "final_payment");
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      amountStars: 475,
      payload: payloads[0],
      purpose: "final_payment",
    });

    const raceLinks = ["https://t.me/$invoice-2", "https://t.me/$invoice-3"];
    expect(raceLinks).toContain(invoice.telegramInvoiceLink);
    const losingLink = raceLinks.find(
      (link) => link !== invoice.telegramInvoiceLink,
    )!;
    expect(JSON.stringify(world.scheduler.jobs)).not.toContain(losingLink);
    expect(JSON.stringify(world.gateway.messages)).not.toContain(losingLink);

    await runDueJobs(world, new Date(NOW_VALUE.getTime() + 60_000));
    expect(world.gateway.invoiceLinks).toHaveLength(3);
    expect(invoicesFor(world, order.id, "final_payment")).toHaveLength(1);
    expect(messagesWithUrl(world, losingLink)).toEqual([]);
    expect(messagesWithUrl(world, invoice.telegramInvoiceLink).length).toBeGreaterThanOrEqual(
      1,
    );
  });
});
