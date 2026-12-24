import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  LATER,
  OUTSIDE_WINDOW,
  collectButtons,
  createDeliveredBotWorld,
  expectRevisionFeePaymentMessage,
  findPayActionData,
  hasPayAction,
  revisionFeeInvoicesFor,
  revisionFeePaymentJobs,
  revisionFeePaymentMessages,
  runDueJobs,
  sendCustomerMessage,
  startRevisionIntake,
  textOf,
} from "./spec-05-ticket-02-harness";

function isInvoiceLinkMessage(input: any): boolean {
  return collectButtons([input]).some(
    (button: any) => typeof button.url === "string",
  );
}

describe("spec-05-ticket-02 Revision Fee payment message job", () => {
  it("enqueues one durable payment message job carrying the stored invoice link and Persian copy and attempts it immediately after commit", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-message-immediate",
      OUTSIDE_WINDOW,
    );
    await startRevisionIntake(world, order.id);
    const mark = world.gateway.messages.length;
    await sendCustomerMessage(world, "درخواست هزینه‌دار");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request?.feeRequired).toBe(true);
    const invoices = revisionFeeInvoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];

    const messages = revisionFeePaymentMessages(world, invoice);
    expect(messages).toHaveLength(1);
    expectRevisionFeePaymentMessage(messages[0], invoice);

    const replyMessages = world.gateway.messages
      .slice(mark)
      .filter((message: any) => message !== messages[0]);
    expect(textOf(replyMessages)).toMatch(/هزینه/);
    expect(findPayActionData(replyMessages)).toEqual(expect.any(String));

    const jobs = revisionFeePaymentJobs(world, invoice);
    expect(jobs).toHaveLength(1);
    const job = jobs[0];
    expect(job.kind).toBe("telegram.send_message");
    expect(new Date(job.runAt).getTime()).toBe(OUTSIDE_WINDOW.getTime());
    expect(job.maxAttempts).toBe(8);
    expect(job.backoffMs).toBe(5_000);
    expect(job.status).toBe("pending");
    expect(typeof job.dedupeKey).toBe("string");
    expect(job.dedupeKey.length).toBeGreaterThan(0);
    expect(job.payload).toMatchObject({
      chatId: CUSTOMER_CHAT,
      text: expect.stringMatching(/[\u0600-\u06FF]/),
    });
    expect(
      collectButtons([job.payload]).some(
        (button: any) => button.url === invoice.telegramInvoiceLink,
      ),
    ).toBe(true);
  });

  it("keeps the payment message as a durable retryable job on immediate delivery failure and delivers it once on retry", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-message-retry",
      OUTSIDE_WINDOW,
    );
    await startRevisionIntake(world, order.id);
    world.gateway.sendMessageFailurePredicate = isInvoiceLinkMessage;
    const mark = world.gateway.messages.length;

    await sendCustomerMessage(world, "درخواست هزینه‌دار");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request?.feeRequired).toBe(true);
    const invoices = revisionFeeInvoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];

    expect(revisionFeePaymentMessages(world, invoice)).toEqual([]);
    const jobs = revisionFeePaymentJobs(world, invoice);
    expect(jobs).toHaveLength(1);
    const job = jobs[0];
    expect(job.status).toBe("pending");
    expect(job.attempts).toBe(0);

    const replyMessages = world.gateway.messages.slice(mark);
    expect(textOf(replyMessages)).toMatch(/هزینه/);
    expect(hasPayAction(replyMessages)).toBe(true);
    expect(findPayActionData(replyMessages)).toEqual(expect.any(String));

    world.gateway.sendMessageFailurePredicate = null;
    const ran = await runDueJobs(world, OUTSIDE_WINDOW);
    expect(ran).toBeGreaterThanOrEqual(1);
    expect(job.status).toBe("done");
    const delivered = revisionFeePaymentMessages(world, invoice);
    expect(delivered).toHaveLength(1);
    expectRevisionFeePaymentMessage(delivered[0], invoice);

    const ranAgain = await runDueJobs(world, LATER);
    expect(ranAgain).toBe(0);
    expect(revisionFeePaymentMessages(world, invoice)).toHaveLength(1);
    expect(revisionFeePaymentJobs(world, invoice)).toHaveLength(1);
  });
});
