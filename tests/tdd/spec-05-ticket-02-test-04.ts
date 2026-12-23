import { describe, expect, it } from "vitest";
import {
  LATER,
  OUTSIDE_WINDOW,
  createDeliveredBotWorld,
  forwardJobsFor,
  makeDocx,
  makeRevisionFeePayment,
  revisionFeeInvoicesFor,
  revisionFeePaymentJobs,
  sendCustomerDocx,
  sendCustomerMessage,
  startRevisionIntake,
} from "./spec-05-ticket-02-harness";

describe("spec-05-ticket-02 edit preserves request, invoice, and payment linkage", () => {
  it("keeps the same Submitted request, revision_fee invoice, and applied payment linkage across text and .docx edits while reusing the stable link and payment job", async () => {
    const { world, order } = await createDeliveredBotWorld(
      "fee-edit-linkage",
      OUTSIDE_WINDOW,
    );
    await startRevisionIntake(world, order.id);
    await sendCustomerMessage(world, "متن اولیه درخواست");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      status: "submitted",
      feeRequired: true,
      contentText: "متن اولیه درخواست",
    });
    const invoices = revisionFeeInvoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    const payment = makeRevisionFeePayment(order.id, request!.id);
    world.paymentsRepository.seedPayment(payment);

    const invoicesBefore = structuredClone(
      world.paymentsRepository.snapshot().invoices,
    );
    const paymentsBefore = structuredClone(
      world.paymentsRepository.snapshot().payments,
    );
    expect(revisionFeePaymentJobs(world, invoice)).toHaveLength(1);

    world.clock.set(LATER);
    await sendCustomerMessage(world, "متن ویرایش‌شده درخواست");

    const afterText = await world.revisions.findActiveForOrder(order.id);
    expect(afterText).toMatchObject({
      id: request!.id,
      status: "submitted",
      contentText: "متن ویرایش‌شده درخواست",
      feeRequired: true,
    });
    expect(world.revisionsRepository.allRequests()).toHaveLength(1);
    expect(world.paymentsRepository.snapshot().invoices).toEqual(invoicesBefore);
    expect(world.paymentsRepository.snapshot().payments).toEqual(paymentsBefore);
    expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(
      invoice,
    );
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request!.id,
      }),
    ).toEqual(payment);
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect(revisionFeePaymentJobs(world, invoice)).toHaveLength(1);

    const docx = makeDocx({
      fileId: "tg-edit-docx",
      fileUniqueId: "tg-edit-docx-unique",
      fileName: "edit.docx",
      fileSize: 2048,
    });
    await sendCustomerDocx(world, docx);

    const afterDocx = await world.revisions.findActiveForOrder(order.id);
    expect(afterDocx).toMatchObject({
      id: request!.id,
      status: "submitted",
      contentText: "متن ویرایش‌شده درخواست",
      docxFileId: "tg-edit-docx",
      docxFileUniqueId: "tg-edit-docx-unique",
      docxFileName: "edit.docx",
      docxFileSize: 2048,
      feeRequired: true,
    });
    expect(forwardJobsFor(world, request!.id)).toHaveLength(1);
    expect(world.paymentsRepository.snapshot().invoices).toEqual(invoicesBefore);
    expect(world.paymentsRepository.snapshot().payments).toEqual(paymentsBefore);
    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect(revisionFeePaymentJobs(world, invoice)).toHaveLength(1);
    expect(revisionFeeInvoicesFor(world, order.id)).toEqual([invoice]);
  });
});
