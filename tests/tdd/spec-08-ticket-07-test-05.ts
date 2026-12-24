import { describe, expect, it } from "vitest";
import {
  JUST_BEYOND_WINDOW,
  combinedText,
  createDeliveredTicket07World,
  invoiceEnsureJobs,
  loginManager,
  makeUploadRef,
  messagesSince,
  paymentMessagesForInvoice,
  postConfirmRevision,
  revisionFeeInvoices,
  runDueJobs,
  sendCallback,
  sendMessage,
  sendPreCheckout,
  sendSuccessfulPayment,
  startRevisionIntake,
} from "./spec-08-ticket-07-harness";

describe("spec-08-ticket-07 new chargeable requests after withdrawal or fulfilment", () => {
  it("assesses 135 for a new chargeable request after withdrawal", async () => {
    const { world, order } = await createDeliveredTicket07World(7501, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    await world.publishPrices({ revisionFee: 125 });
    await startRevisionIntake(world, order.id);
    await sendMessage(world, "درخواست نخست");
    const first = await world.revisions.findActiveForOrder(order.id);
    expect(first).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });

    await sendCallback(world, "revision:withdraw:" + first!.id);
    expect((await world.revisions.get(first!.id))?.status).toBe("withdrawn");
    await world.publishPrices({ revisionFee: 135 });

    const mark = world.gateway.messages.length;
    await startRevisionIntake(world, order.id);
    await sendMessage(world, "درخواست دوم");
    const requests = await world.revisions.listByOrder(order.id);
    const second = requests.find((request: any) => request.status === "submitted");
    expect(second).toMatchObject({
      feeRequired: true,
      feeStars: 135,
      feeVersion: 3,
    });

    const invoices = revisionFeeInvoices(world, order.id);
    expect(
      invoices.some(
        (invoice: any) =>
          invoice.revisionRequestId === second!.id &&
          invoice.amountStars === 135,
      ),
    ).toBe(true);
    expect(invoiceEnsureJobs(world, second!.id)).toHaveLength(1);
    const paymentMessages = paymentMessagesForInvoice(
      world,
      invoices.find((invoice: any) => invoice.revisionRequestId === second!.id),
    );
    expect(paymentMessages.length).toBeGreaterThanOrEqual(1);
    expect(paymentMessages[0].text).toContain("۱۳۵");
    expect(combinedText(messagesSince(world, mark))).toContain("۱۳۵");
    expect(combinedText(messagesSince(world, mark))).not.toContain("۱۲۵");
  });

  it("assesses 135 for a new chargeable request after a paid revision is fulfilled", async () => {
    const { world, order } = await createDeliveredTicket07World(7502, {
      initialNow: JUST_BEYOND_WINDOW,
    });
    await world.publishPrices({ revisionFee: 125 });
    await startRevisionIntake(world, order.id);
    await sendMessage(world, "درخواست پرداختی");
    const first = await world.revisions.findActiveForOrder(order.id);
    expect(first).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });

    await runDueJobs(world, JUST_BEYOND_WINDOW);
    const invoice = revisionFeeInvoices(world, order.id).find(
      (candidate: any) => candidate.revisionRequestId === first!.id,
    );
    expect(invoice).toMatchObject({ amountStars: 125 });
    await sendPreCheckout(world, {
      preCheckoutQueryId: "pc-7502",
      invoicePayload: invoice.payload,
      totalAmount: 125,
    });
    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({ ok: true });
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 125,
      chargeId: "tg-rev-7502",
      providerChargeId: "prov-7502",
    });

    world.clock.set(new Date(JUST_BEYOND_WINDOW.getTime() + 60_000));
    const login = await loginManager(world);
    const confirmed = await postConfirmRevision(world, login, first!.id);
    expect(confirmed.statusCode).toBe(303);
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");

    await world.publishPrices({ revisionFee: 135 });
    const upload = await world.operations.uploadDeliverable(
      order.id,
      makeUploadRef({
        fileId: "tg-rev-7502-v2",
        fileUniqueId: "tg-unique-7502-v2",
        fileName: "revision-v2.zip",
      }),
    );
    expect(upload.version.version).toBe(2);
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect((await world.revisions.get(first!.id))?.status).toBe("fulfilled");

    const mark = world.gateway.messages.length;
    await startRevisionIntake(world, order.id);
    await sendMessage(world, "درخواست پس از انجام");
    const requests = await world.revisions.listByOrder(order.id);
    const second = requests.find((request: any) => request.status === "submitted");
    expect(second).toMatchObject({
      feeRequired: true,
      feeStars: 135,
      feeVersion: 3,
    });
    const invoices = revisionFeeInvoices(world, order.id);
    expect(
      invoices.some(
        (candidate: any) =>
          candidate.revisionRequestId === second!.id &&
          candidate.amountStars === 135,
      ),
    ).toBe(true);
    expect(combinedText(messagesSince(world, mark))).toContain("۱۳۵");
  });
});
