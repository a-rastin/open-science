import { describe, expect, it } from "vitest";
import {
  OUTSIDE_WINDOW,
  READY_TIME,
  createDeliveredBotWorld,
  expectRevisionFeePaymentMessage,
  findOrderAction,
  makeRevisionFeeInvoice,
  makeStateOrder,
  revisionFeeInvoicesFor,
  revisionFeePaymentJobs,
  revisionFeePaymentMessages,
  sendCustomerCallback,
  sendCustomerMessage,
  startRevisionIntake,
} from "./spec-05-ticket-02-harness";

describe("spec-05-ticket-02 Revision Fee invoice at submission", () => {
  it("ensures one 100-Star XTR revision_fee invoice linked to the Submitted request and Order with a unique payload and one createInvoiceLink call", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-invoice-create",
      OUTSIDE_WINDOW,
    );
    await startRevisionIntake(world, order.id);
    const mark = world.gateway.messages.length;
    await sendCustomerMessage(world, "درخواست هزینه‌دار");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      orderId: order.id,
      status: "submitted",
      feeRequired: true,
    });

    const allInvoices = world.paymentsRepository.invoicesForOrder(order.id);
    expect(allInvoices).toHaveLength(1);
    const invoices = revisionFeeInvoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      id: expect.any(String),
      orderId: order.id,
      revisionRequestId: request!.id,
      purpose: "revision_fee",
      amountStars: 100,
      payload: `os:invoice:${invoice.id}`,
      createdAt: OUTSIDE_WINDOW,
    });
    expect(invoice.telegramInvoiceLink.length).toBeGreaterThan(0);
    expect(invoice.payload).not.toBe(`os:invoice:${request!.id}`);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const linkCall = world.gateway.invoiceLinks[0];
    expect(linkCall.currency).toBe("XTR");
    expect(linkCall.prices.length).toBeGreaterThan(0);
    expect(
      linkCall.prices.reduce((sum: number, price: any) => sum + price.amount, 0),
    ).toBe(100);
    expect(linkCall.prices.every((price: any) => Number.isInteger(price.amount))).toBe(
      true,
    );
    expect(linkCall.payload).toBe(invoice.payload);

    expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(
      invoice,
    );
    expect(
      await world.payments.getInvoiceForTarget({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request!.id,
      }),
    ).toEqual(invoice);
    expect(await world.payments.listForOrder(order.id)).toEqual([]);

    const paymentMessages = revisionFeePaymentMessages(world, invoice);
    expect(paymentMessages).toHaveLength(1);
    expectRevisionFeePaymentMessage(paymentMessages[0], invoice);
    const replyMessages = world.gateway.messages
      .slice(mark)
      .filter((message: any) => message !== paymentMessages[0]);
    expect(replyMessages.length).toBeGreaterThan(0);
    expect(replyMessages.map((m: any) => m.text ?? "").join("\n")).toMatch(/هزینه/);
  });

  it("issues distinct invoices with distinct os:invoice payloads for separate fee-required Revision Requests", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-invoice-distinct",
      OUTSIDE_WINDOW,
    );
    const otherOrder = makeStateOrder("delivered", {
      id: "fee-invoice-distinct-other",
      readyAt: READY_TIME,
      title: "سفارش دوم",
      customerPhone: order.customerPhone,
    });
    world.ordersRepository.seed(otherOrder);
    await (world as any).deliverablesRepository.insert({
      id: "deliverable-fee-invoice-distinct-other-v1",
      orderId: otherOrder.id,
      version: 1,
      revisionRequestId: null,
      fileName: "proposal.zip",
      telegramChatId: "-100900002",
      telegramMessageId: 999,
      telegramFileId: "tg-file-other",
      telegramFileUniqueId: "tg-unique-other",
      fileSizeBytes: 2048,
      uploadedAt: READY_TIME,
      deliveredAt: READY_TIME,
    });

    await startRevisionIntake(world, order.id);
    await sendCustomerMessage(world, "درخواست هزینه‌دار اول");
    const first = await world.revisions.findActiveForOrder(order.id);
    const firstInvoices = revisionFeeInvoicesFor(world, order.id);
    expect(firstInvoices).toHaveLength(1);

    const otherData = await findOrderAction(world, otherOrder.id, "درخواست بازنگری");
    await sendCustomerCallback(world, otherData);
    await sendCustomerMessage(world, "درخواست هزینه‌دار دوم");
    const second = await world.revisions.findActiveForOrder(otherOrder.id);
    const secondInvoices = revisionFeeInvoicesFor(world, otherOrder.id);
    expect(secondInvoices).toHaveLength(1);
    expect(firstInvoices[0].revisionRequestId).toBe(first!.id);
    expect(secondInvoices[0].revisionRequestId).toBe(second!.id);
    expect(firstInvoices[0].payload).toBe(`os:invoice:${firstInvoices[0].id}`);
    expect(secondInvoices[0].payload).toBe(`os:invoice:${secondInvoices[0].id}`);
    expect(firstInvoices[0].payload).not.toBe(secondInvoices[0].payload);
    expect(firstInvoices[0].telegramInvoiceLink).not.toBe(
      secondInvoices[0].telegramInvoiceLink,
    );
    expect(world.gateway.invoiceLinks).toHaveLength(2);
  });

  it("reuses an existing revision_fee invoice for the request without another createInvoiceLink call and still sends its stored payment message", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-invoice-reuse",
      OUTSIDE_WINDOW,
    );
    world.idSource.counter = 40;
    const requestId = `00000000-0000-4000-8000-${String(41).padStart(12, "0")}`;
    const existing = makeRevisionFeeInvoice(order.id, requestId, {
      id: "existing-revision-fee-invoice",
      telegramInvoiceLink: "https://t.me/$existing-revision-fee-invoice",
    });
    await world.paymentsRepository.insertInvoice(existing);

    await startRevisionIntake(world, order.id);
    await sendCustomerMessage(world, "درخواست هزینه‌دار");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request?.id).toBe(requestId);
    expect(world.gateway.invoiceLinks).toHaveLength(0);
    expect(
      world.paymentsRepository
        .invoicesForOrder(order.id)
        .filter((invoice: any) => invoice.purpose === "revision_fee"),
    ).toEqual([existing]);

    const paymentMessages = revisionFeePaymentMessages(world, existing);
    expect(paymentMessages).toHaveLength(1);
    expectRevisionFeePaymentMessage(paymentMessages[0], existing);
    expect(revisionFeePaymentJobs(world, existing)).toHaveLength(1);
  });

  it("keeps the Submitted request and durable invoice.ensure work when createInvoiceLink fails after commit", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-invoice-rollback",
      OUTSIDE_WINDOW,
    );
    await startRevisionIntake(world, order.id);
    world.gateway.createInvoiceLinkError = new Error(
      "Telegram invoice link unavailable",
    );

    let rejected = false;
    try {
      await sendCustomerMessage(world, "درخواست هزینه‌دار");
    } catch {
      rejected = true;
    }
    expect(rejected).toBe(true);
    expect(await world.revisions.findActiveForOrder(order.id)).toMatchObject({
      status: "submitted",
      feeRequired: true,
      feeStars: 100,
      feeVersion: 1,
    });
    expect(revisionFeeInvoicesFor(world, order.id)).toEqual([]);
    expect(world.paymentsRepository.invoicesForOrder(order.id)).toEqual([]);
    expect(world.gateway.invoiceLinks).toHaveLength(0);
    expect(
      world.scheduler.jobs.filter((job: any) => job.kind === "invoice.ensure"),
    ).toHaveLength(1);
    expect(
      world.scheduler.jobs.filter((job: any) => job.kind === "telegram.send_message"),
    ).toEqual([]);
  });
});
