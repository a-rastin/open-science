import { describe, expect, it } from "vitest";
import {
  JUST_BEYOND_WINDOW,
  createDeliveredTicket07World,
  invoiceEnsureJobs,
  loginManager,
  makeDocx,
  messagesSince,
  paymentMessagesForInvoice,
  postConfirmRevision,
  revisionFeeInvoices,
  runDueJobs,
  sendCallback,
  sendDocx,
  sendMessage,
  sendPreCheckout,
  sendSuccessfulPayment,
  startRevisionIntake,
  urlButtons,
} from "./spec-08-ticket-07-harness";

function totalStars(prices: Array<{ amount: number }>): number {
  return prices.reduce((sum, price) => sum + price.amount, 0);
}

describe("spec-08-ticket-07 frozen Revision Fee through edits, retries, refunds, and repayment", () => {
  it("preserves 125 through a lost link, text and docx edits, restart, and pointer removal, then retries one winning invoice", async () => {
    const { world, order } = await createDeliveredTicket07World(7401, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    await world.publishPrices({ revisionFee: 125 });
    await startRevisionIntake(world, order.id);
    world.gateway.loseNextInvoiceLink();

    try {
      await sendMessage(world, "درخواست هزینه‌دار");
    } catch {
      // A lost link response may surface after the submission commits.
    }

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      status: "submitted",
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });
    expect(revisionFeeInvoices(world, order.id)).toEqual([]);
    expect(invoiceEnsureJobs(world, request!.id)).toHaveLength(1);
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const lostPayload = world.gateway.invoiceLinks[0].payload;
    expect(lostPayload).toMatch(/^os:invoice:/);

    await world.publishPrices({ revisionFee: 135 });
    await sendMessage(world, "متن ویرایش‌شده");
    expect(await world.revisions.get(request!.id)).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
      contentText: "متن ویرایش‌شده",
    });
    await sendDocx(
      world,
      makeDocx({
        fileName: "revision-v2.docx",
        fileUniqueId: "docx-unique-7401",
      }),
    );
    expect(await world.revisions.get(request!.id)).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
      docxFileName: "revision-v2.docx",
    });
    expect(revisionFeeInvoices(world, order.id)).toEqual([]);
    expect(invoiceEnsureJobs(world, request!.id)).toHaveLength(1);

    world.removePricingPointer();
    world.restartOperations();
    const job = invoiceEnsureJobs(world, request!.id)[0];
    expect(job).toBeTruthy();
    const retryAt = new Date(
      Math.max(world.clock.now().getTime(), new Date(job.runAt).getTime()),
    );
    world.clock.set(retryAt);
    const ran = await runDueJobs(world, retryAt);
    expect(ran).toBeGreaterThanOrEqual(1);
    await runDueJobs(world, new Date(retryAt.getTime() + 60_000));

    const attempts = world.gateway.invoiceLinks;
    expect(attempts).toHaveLength(2);
    expect(attempts[0].payload).toBe(lostPayload);
    expect(attempts[1].payload).toBe(lostPayload);
    expect(attempts.map((call: any) => totalStars(call.prices))).toEqual([
      125, 125,
    ]);

    const invoices = revisionFeeInvoices(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: request!.id,
      purpose: "revision_fee",
      amountStars: 125,
      payload: lostPayload,
    });

    const paymentMessages = paymentMessagesForInvoice(world, invoice);
    expect(paymentMessages.length).toBeGreaterThanOrEqual(1);
    expect(paymentMessages[0].text).toContain("۱۲۵");
    expect(
      urlButtons(paymentMessages).some(
        (button) => button.url === invoice.telegramInvoiceLink,
      ),
    ).toBe(true);

    const linkCount = world.gateway.invoiceLinks.length;
    await sendCallback(world, "revision:pay:" + request!.id);
    expect(world.gateway.invoiceLinks).toHaveLength(linkCount);
    expect(revisionFeeInvoices(world, order.id)).toEqual([invoice]);
  });

  it("preserves 125 through a blocked confirmation, refund, and repayment without a pointer", async () => {
    const { world, order } = await createDeliveredTicket07World(7402, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    await world.publishPrices({ revisionFee: 125 });
    await startRevisionIntake(world, order.id);
    await sendMessage(world, "درخواست هزینه‌دار");
    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });

    await world.publishPrices({ revisionFee: 135 });
    await runDueJobs(world, JUST_BEYOND_WINDOW);
    const invoices = revisionFeeInvoices(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({ amountStars: 125 });

    await sendPreCheckout(world, {
      preCheckoutQueryId: "pc-7402-1",
      invoicePayload: invoice.payload,
      totalAmount: 125,
    });
    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({ ok: true });
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 125,
      chargeId: "tg-rev-7402-initial",
      providerChargeId: "prov-7402-initial",
    });
    const applied = await world.payments.findApplied({
      orderId: order.id,
      purpose: "revision_fee",
      revisionRequestId: request!.id,
    });
    expect(applied).toMatchObject({ amountStars: 125 });

    world.clock.set(new Date(JUST_BEYOND_WINDOW.getTime() + 60_000));
    await world.payments.refundPayment(applied!.id);
    const refunded = await world.payments.getPaymentById(applied!.id);
    expect(refunded?.refundedAt).toEqual(world.clock.now());

    world.removePricingPointer();
    world.restartOperations();
    const login = await loginManager(world);
    const blocked = await postConfirmRevision(world, login, request!.id);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.body).toContain('data-error-code="REVISION_FEE_UNPAID"');
    expect(blocked.body).toContain("هزینهٔ بازنگری هنوز پرداخت نشده است.");
    expect(await world.revisions.get(request!.id)).toMatchObject({
      status: "submitted",
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
      chargeKind: null,
      confirmedAt: null,
    });
    expect(revisionFeeInvoices(world, order.id)).toEqual([invoice]);

    await sendPreCheckout(world, {
      preCheckoutQueryId: "pc-7402-2",
      invoicePayload: invoice.payload,
      totalAmount: 125,
    });
    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({ ok: true });
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 125,
      chargeId: "tg-rev-7402-repay",
      providerChargeId: "prov-7402-repay",
    });
    const replacement = await world.payments.findApplied({
      orderId: order.id,
      purpose: "revision_fee",
      revisionRequestId: request!.id,
    });
    expect(replacement).toMatchObject({ amountStars: 125, refundedAt: null });
    expect(replacement!.id).not.toBe(applied!.id);

    const confirmed = await postConfirmRevision(world, login, request!.id);
    expect(confirmed.statusCode).toBe(303);
    expect(await world.revisions.get(request!.id)).toMatchObject({
      status: "confirmed",
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
      chargeKind: "fee",
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
  });

  it("suppresses obsolete Revision Fee payment messages after withdrawal", async () => {
    const { world, order } = await createDeliveredTicket07World(7403, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    await world.publishPrices({ revisionFee: 125 });
    await startRevisionIntake(world, order.id);
    world.gateway.failNextSendMessage("initial Revision Fee send failed");
    await sendMessage(world, "درخواست هزینه‌دار");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });
    const invoice = revisionFeeInvoices(world, order.id)[0];
    expect(invoice).toMatchObject({ amountStars: 125 });
    expect(paymentMessagesForInvoice(world, invoice)).toEqual([]);

    await sendCallback(world, "revision:withdraw:" + request!.id);
    expect((await world.revisions.get(request!.id))?.status).toBe("withdrawn");
    const mark = world.gateway.messages.length;
    await runDueJobs(world, new Date(JUST_BEYOND_WINDOW.getTime() + 60_000));
    expect(paymentMessagesForInvoice(world, invoice)).toEqual([]);
    expect(
      urlButtons(messagesSince(world, mark)).some(
        (button) => button.url === invoice.telegramInvoiceLink,
      ),
    ).toBe(false);
  });

  it("suppresses obsolete Revision Fee payment messages after settlement", async () => {
    const { world, order } = await createDeliveredTicket07World(7404, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    await world.publishPrices({ revisionFee: 125 });
    await startRevisionIntake(world, order.id);
    world.gateway.failNextSendMessage("initial Revision Fee send failed");
    await sendMessage(world, "درخواست هزینه‌دار");
    const request = await world.revisions.findActiveForOrder(order.id);
    const invoice = revisionFeeInvoices(world, order.id)[0];
    expect(invoice).toMatchObject({ amountStars: 125 });

    await sendPreCheckout(world, {
      preCheckoutQueryId: "pc-7404",
      invoicePayload: invoice.payload,
      totalAmount: 125,
    });
    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({ ok: true });
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 125,
      chargeId: "tg-rev-7404",
      providerChargeId: "prov-7404",
    });
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request!.id,
      }),
    ).toMatchObject({ amountStars: 125 });

    const mark = world.gateway.messages.length;
    await runDueJobs(world, new Date(JUST_BEYOND_WINDOW.getTime() + 60_000));
    expect(paymentMessagesForInvoice(world, invoice)).toEqual([]);
    expect(
      urlButtons(messagesSince(world, mark)).some(
        (button) => button.url === invoice.telegramInvoiceLink,
      ),
    ).toBe(false);
  });
});
