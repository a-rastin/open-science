import { describe, expect, it } from "vitest";
import {
  JUST_BEYOND_WINDOW,
  NOW_VALUE,
  createDeliveredTicket07World,
  deadlineJobsFor,
  getManagerOrderPage,
  header,
  invoiceEnsureJobs,
  loginManager,
  paymentMessagesForInvoice,
  postConfirmRevision,
  revisionFeeInvoices,
  runDueJobs,
  sendMessage,
  sendPreCheckout,
  sendSuccessfulPayment,
  startRevisionIntake,
  uuid,
} from "./spec-08-ticket-07-harness";

describe("spec-08-ticket-07 chargeable confirmation path and dashboard block", () => {
  it("blocks dashboard confirmation with REVISION_FEE_UNPAID, commits the 125 assessment and invoice work, and confirms after payment without a pointer", async () => {
    const { world, order } = await createDeliveredTicket07World(7301, {
      initialNow: NOW_VALUE,
    });
    await world.publishPrices({ revisionFee: 125 });

    await startRevisionIntake(world, order.id);
    await sendMessage(world, "درخواست داخل پنجره");
    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      status: "submitted",
      feeRequired: false,
      feeStars: null,
      feeVersion: null,
    });

    world.clock.set(JUST_BEYOND_WINDOW);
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
      turnaroundDeadlineAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(
      (await world.revisionsRepository.getEntitlement(order.id))
        ?.freeRevisionSpentAt ?? null,
    ).toBeNull();

    const jobs = invoiceEnsureJobs(world, request!.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "invoice.ensure",
      dedupeKey: "invoice:revision_fee:" + request!.id + ":ensure",
    });

    await runDueJobs(world, JUST_BEYOND_WINDOW);
    const invoices = revisionFeeInvoices(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: request!.id,
      purpose: "revision_fee",
      amountStars: 125,
    });
    const paymentMessages = paymentMessagesForInvoice(world, invoice);
    expect(paymentMessages.length).toBeGreaterThanOrEqual(1);
    expect(paymentMessages[0].text).toContain("۱۲۵");

    await world.publishPrices({ revisionFee: 135 });
    const linksBefore = world.gateway.invoiceLinks.length;
    const secondBlock = await postConfirmRevision(world, login, request!.id);
    expect(secondBlock.statusCode).toBe(409);
    expect(secondBlock.body).toContain("هزینهٔ بازنگری هنوز پرداخت نشده است.");
    expect(await world.revisions.get(request!.id)).toMatchObject({
      status: "submitted",
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });
    expect(world.gateway.invoiceLinks).toHaveLength(linksBefore);

    const detail = await getManagerOrderPage(world, login, order.id);
    expect(detail.statusCode).toBe(200);
    expect(detail.body).toContain("پرداخت‌نشده");

    world.removePricingPointer();
    world.restartOperations();
    await sendPreCheckout(world, {
      preCheckoutQueryId: "pc-7301",
      invoicePayload: invoice.payload,
      totalAmount: 125,
    });
    expect(world.gateway.preCheckoutAnswers.at(-1)).toEqual({
      preCheckoutQueryId: "pc-7301",
      ok: true,
    });
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 125,
      chargeId: "tg-rev-7301",
      providerChargeId: "prov-7301",
    });
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request!.id,
      }),
    ).toMatchObject({
      amountStars: 125,
      appliedAt: JUST_BEYOND_WINDOW,
      refundedAt: null,
    });

    const confirmedResponse = await postConfirmRevision(world, login, request!.id);
    expect(confirmedResponse.statusCode).toBe(303);
    expect(header(confirmedResponse, "location")).toBe("/manager/revisions");
    expect(await world.revisions.get(request!.id)).toMatchObject({
      status: "confirmed",
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
      chargeKind: "fee",
      confirmedAt: JUST_BEYOND_WINDOW,
      turnaroundDeadlineAt: new Date(JUST_BEYOND_WINDOW.getTime() + 4 * 24 * 60 * 60 * 1000),
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(deadlineJobsFor(world, request!.id)).toHaveLength(1);
    expect(revisionFeeInvoices(world, order.id)).toEqual([invoice]);
  });

  it("requires an applied unrefunded Payment matching the frozen 125 before confirmation", async () => {
    const { world, order } = await createDeliveredTicket07World(7302, {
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

    world.paymentsRepository.seedPayment({
      id: uuid(73020),
      orderId: order.id,
      revisionRequestId: request!.id,
      purpose: "revision_fee",
      amountStars: 135,
      telegramPaymentChargeId: "tg-wrong-amount-7302",
      providerPaymentChargeId: "prov-wrong-amount-7302",
      telegramUserId: "customer-user-1",
      paidAt: JUST_BEYOND_WINDOW,
      appliedAt: JUST_BEYOND_WINDOW,
      refundedAt: null,
      createdAt: JUST_BEYOND_WINDOW,
    });

    world.clock.set(new Date(JUST_BEYOND_WINDOW.getTime() + 1_000));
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
      confirmedAt: null,
      turnaroundDeadlineAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
  });
});
