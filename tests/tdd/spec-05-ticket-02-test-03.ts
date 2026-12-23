import { describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  OUTSIDE_WINDOW,
  createDeliveredBotWorld,
  findPayActionData,
  hasPayAction,
  makeRevisionRequest,
  openOrderDetail,
  payActionButtons,
  revisionFeeInvoicesFor,
  revisionFeePaymentJobs,
  revisionFeePaymentMessages,
  seedRevision,
  sendCustomerCallback,
  sendCustomerMessage,
  startRevisionIntake,
  textOf,
} from "./spec-05-ticket-02-harness";

describe("spec-05-ticket-02 Customer pay Revision Fee action", () => {
  it("shows fee-required state and a pay action in the bot reply and the action reuses the invoice and resends the stored payment message through the deduped durable job", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-action-reply",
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
    const replyMessages = world.gateway.messages.slice(mark);
    expect(textOf(replyMessages)).toMatch(/هزینه/);
    const payData = findPayActionData(replyMessages);
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const jobs = revisionFeePaymentJobs(world, invoice);
    expect(jobs).toHaveLength(1);
    const job = jobs[0];

    const actionMark = world.gateway.messages.length;
    await sendCustomerCallback(world, payData);

    const resent = world.gateway.messages.slice(actionMark);
    const resentPayment = revisionFeePaymentMessages(world, invoice).filter(
      (message: any) => !replyMessages.includes(message),
    );
    expect(resentPayment).toHaveLength(1);
    expect(resent.length).toBeGreaterThanOrEqual(1);
    expect(revisionFeeInvoicesFor(world, order.id)).toEqual([invoice]);
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect(revisionFeePaymentJobs(world, invoice)).toHaveLength(1);
    expect(revisionFeePaymentJobs(world, invoice)[0].dedupeKey).toBe(job.dedupeKey);
    expect(revisionFeePaymentJobs(world, invoice)[0].payload).toEqual(job.payload);
  });

  it("offers the pay action on the Order detail for a Submitted fee-required request, ensures a missing invoice, and resends its payment message", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-action-missing-invoice",
      OUTSIDE_WINDOW,
    );
    const request = seedRevision(
      world,
      makeRevisionRequest(order.id, {
        id: "rev-pay-missing-invoice",
        contentText: "درخواست هزینه‌دار",
        feeRequired: true,
        createdAt: OUTSIDE_WINDOW,
        updatedAt: OUTSIDE_WINDOW,
      }),
    );
    expect(revisionFeeInvoicesFor(world, order.id)).toEqual([]);

    const detail = await openOrderDetail(world, order.id);
    expect(textOf(detail)).toMatch(/هزینه/);
    const payData = findPayActionData(detail);
    const mark = world.gateway.messages.length;
    await sendCustomerCallback(world, payData);

    const invoices = revisionFeeInvoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: request.id,
      purpose: "revision_fee",
      amountStars: 100,
      payload: `os:invoice:${invoice.id}`,
    });
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect(world.gateway.invoiceLinks[0].currency).toBe("XTR");
    expect(
      world.gateway.invoiceLinks[0].prices.reduce(
        (sum: number, price: any) => sum + price.amount,
        0,
      ),
    ).toBe(100);
    expect(revisionFeePaymentMessages(world, invoice)).toHaveLength(1);
    expect(revisionFeePaymentJobs(world, invoice)).toHaveLength(1);
    expect(world.gateway.messages.length).toBeGreaterThan(mark);
  });

  it("reuses the same revision_fee invoice, payload, and link across repeated pay actions without duplicating invoices or payment jobs", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-action-repeated",
      OUTSIDE_WINDOW,
    );
    await startRevisionIntake(world, order.id);
    const mark = world.gateway.messages.length;
    await sendCustomerMessage(world, "درخواست هزینه‌دار");
    const payData = findPayActionData(world.gateway.messages.slice(mark));
    const invoice = revisionFeeInvoicesFor(world, order.id)[0];
    expect(invoice).toBeTruthy();
    const jobsBefore = revisionFeePaymentJobs(world, invoice);
    expect(jobsBefore).toHaveLength(1);
    const invoiceSnapshot = world.paymentsRepository.snapshot().invoices;

    world.clock.set(LATER);
    const deliveredBefore = revisionFeePaymentMessages(world, invoice).length;
    await sendCustomerCallback(world, payData);
    expect(revisionFeePaymentMessages(world, invoice)).toHaveLength(
      deliveredBefore + 1,
    );
    world.clock.set(new Date(LATER.getTime() + 60_000));
    await sendCustomerCallback(world, payData);
    expect(revisionFeePaymentMessages(world, invoice)).toHaveLength(
      deliveredBefore + 2,
    );

    expect(revisionFeeInvoicesFor(world, order.id)).toEqual([invoice]);
    expect(world.paymentsRepository.snapshot().invoices).toEqual(invoiceSnapshot);
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const jobsAfter = revisionFeePaymentJobs(world, invoice);
    expect(jobsAfter).toHaveLength(1);
    expect(jobsAfter[0].dedupeKey).toBe(jobsBefore[0].dedupeKey);
    expect(jobsAfter[0].payload).toEqual(jobsBefore[0].payload);
  });

  it("creates no invoice or payment action for a free-eligible submission while a fee-required submission gets both", async () => {
    const free = await createDeliveredBotWorld("fee-action-free", NOW);
    await startRevisionIntake(free.world, free.order.id);
    const mark = free.world.gateway.messages.length;
    await sendCustomerMessage(free.world, "درخواست رایگان");

    const freeRequest = await free.world.revisions.findActiveForOrder(free.order.id);
    expect(freeRequest).toMatchObject({
      status: "submitted",
      feeRequired: false,
    });
    expect(revisionFeeInvoicesFor(free.world, free.order.id)).toEqual([]);
    expect(free.world.gateway.invoiceLinks).toEqual([]);
    expect(revisionFeePaymentJobsForAny(free.world)).toEqual([]);
    const freeReply = free.world.gateway.messages.slice(mark);
    expect(payActionButtons(freeReply)).toEqual([]);
    const freeDetail = await openOrderDetail(free.world, free.order.id);
    expect(payActionButtons(freeDetail)).toEqual([]);
    expect(hasPayAction(freeReply)).toBe(false);

    const paid = await createDeliveredBotWorld(
      "fee-action-free-counterpart",
      OUTSIDE_WINDOW,
    );
    await startRevisionIntake(paid.world, paid.order.id);
    const paidMark = paid.world.gateway.messages.length;
    await sendCustomerMessage(paid.world, "درخواست هزینه‌دار");
    expect(revisionFeeInvoicesFor(paid.world, paid.order.id)).toHaveLength(1);
    expect(hasPayAction(paid.world.gateway.messages.slice(paidMark))).toBe(true);
  });
});

function revisionFeePaymentJobsForAny(world: any) {
  return world.scheduler.jobs.filter((job: any) => job.kind === "telegram.send_message");
}
