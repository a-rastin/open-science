
import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  LATER,
  NOW,
  READY_TIME,
  createWorld,
  expectDomainCode,
  expectPersianError,
  makeDocx,
  makeStateOrder,
  seedDeliverable,
  seedRevision,
} from "./spec-05-ticket-01-harness";

function deliveredOrder(id: string) {
  return makeStateOrder("delivered", {
    id,
    readyAt: READY_TIME,
    title: `سفارش ${id}`,
  });
}

async function submittedWorld(id: string, content: Record<string, any>, initialNow = NOW) {
  const order = deliveredOrder(id);
  const world = createWorld({ initialNow, orders: [order] });
  await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
  const request = await world.revisions.submit(order.id, content);
  return { world, order, request };
}

function seededInvoice(orderId: string, revisionRequestId: string) {
  return {
    id: `invoice-${revisionRequestId}-fee`,
    orderId,
    revisionRequestId,
    purpose: "revision_fee" as const,
    amountStars: 100,
    payload: `os:invoice:invoice-${revisionRequestId}-fee`,
    telegramInvoiceLink: `https://t.me/$invoice-${revisionRequestId}-fee`,
    createdAt: NOW,
  };
}

function seededPayment(orderId: string, revisionRequestId: string) {
  return {
    id: `payment-${revisionRequestId}-fee`,
    orderId,
    revisionRequestId,
    purpose: "revision_fee" as const,
    amountStars: 100,
    telegramPaymentChargeId: `tg-charge-${revisionRequestId}`,
    providerPaymentChargeId: `provider-charge-${revisionRequestId}`,
    telegramUserId: "customer-user-1",
    paidAt: NOW,
    appliedAt: NOW,
    refundedAt: null,
    createdAt: NOW,
  };
}

describe("spec-05-ticket-01 Submitted request editing and withdrawal rules", () => {
  it("replaces text and the single .docx on the same Submitted request while preserving the other part", async () => {
    const docx = makeDocx({
      fileId: "f-original",
      fileUniqueId: "u-original",
      fileName: "original.docx",
      fileSize: 1000,
    });
    const { world, request } = await submittedWorld("rev-edit-parts", {
      text: "متن نخست",
    });
    const id = request.id;
    world.clock.set(LATER);

    const withDocx = await world.revisions.updateContent(id, { docx });
    expect(withDocx).toMatchObject({
      id,
      status: "submitted",
      contentText: "متن نخست",
      docxFileId: "f-original",
      docxFileUniqueId: "u-original",
      docxFileName: "original.docx",
      docxFileSize: 1000,
      docxUpdatedAt: LATER,
      createdAt: NOW,
      updatedAt: LATER,
    });

    const withNewText = await world.revisions.updateContent(id, {
      text: "متن جایگزین",
    });
    expect(withNewText).toMatchObject({
      id,
      contentText: "متن جایگزین",
      docxFileId: "f-original",
      docxFileUniqueId: "u-original",
      docxFileName: "original.docx",
      docxFileSize: 1000,
      feeRequired: false,
      createdAt: NOW,
      updatedAt: LATER,
    });

    const replacement = makeDocx({
      fileId: "f-replacement",
      fileUniqueId: "u-replacement",
      fileName: "replacement.DOCX",
      fileSize: 2222,
    });
    const withNewDocx = await world.revisions.updateContent(id, { docx: replacement });
    expect(withNewDocx).toMatchObject({
      id,
      contentText: "متن جایگزین",
      docxFileId: "f-replacement",
      docxFileUniqueId: "u-replacement",
      docxFileName: "replacement.DOCX",
      docxFileSize: 2222,
      docxUpdatedAt: LATER,
      feeRequired: false,
    });
    expect(world.revisionsRepository.allRequests()).toHaveLength(1);
  });

  it("adds text to a .docx-only Submitted request without dropping the document", async () => {
    const docx = makeDocx({
      fileId: "f-only",
      fileUniqueId: "u-only",
      fileName: "only.docx",
      fileSize: 500,
    });
    const { world, request } = await submittedWorld("rev-edit-add-text", { docx });

    const updated = await world.revisions.updateContent(request.id, {
      text: "توضیح تکمیلی",
    });

    expect(updated).toMatchObject({
      id: request.id,
      contentText: "توضیح تکمیلی",
      docxFileId: "f-only",
      docxFileUniqueId: "u-only",
      docxFileName: "only.docx",
      docxFileSize: 500,
    });
  });

  it("rejects an edit that would leave neither text nor .docx and keeps the request unchanged", async () => {
    const { world, request } = await submittedWorld("rev-edit-empty", {
      text: "متن اولیه",
    });
    const before = structuredClone(world.revisionsRepository.allRequests());

    await expectPersianError(
      world.revisions.updateContent(request.id, { text: null, docx: null }),
    );
    await expectPersianError(world.revisions.updateContent(request.id, { text: null }));

    expect(world.revisionsRepository.allRequests()).toEqual(before);
  });

  it("rejects editing and withdrawing requests in Confirmed, Fulfilled, or Withdrawn status with REVISION_NOT_EDITABLE", async () => {
    for (const status of ["confirmed", "fulfilled", "withdrawn"] as const) {
      const order = deliveredOrder(`rev-immutable-${status}`);
      const world = createWorld({ initialNow: NOW, orders: [order] });
      await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
      const request = seedRevision(
        world,
        {
          id: `rev-${status}`,
          orderId: order.id,
          status,
          contentText: "متن ثابت",
          feeRequired: false,
          chargeKind: status === "withdrawn" ? null : "free",
          confirmedAt: status === "withdrawn" ? null : NOW,
          fulfilledAt: status === "fulfilled" ? NOW : null,
          withdrawnAt: status === "withdrawn" ? NOW : null,
          turnaroundDeadlineAt:
            status === "withdrawn" ? null : new Date(NOW.getTime() + 4 * DAY_MS),
          createdAt: NOW,
          updatedAt: NOW,
        },
      );
      const before = structuredClone(world.revisionsRepository.allRequests());

      await expectDomainCode(
        world.revisions.updateContent(request.id, { text: "ویرایش ممنوع" }),
        "REVISION_NOT_EDITABLE",
      );
      await expectDomainCode(
        world.revisions.withdraw(request.id),
        "REVISION_NOT_EDITABLE",
      );
      expect(world.revisionsRepository.allRequests()).toEqual(before);
    }
  });

  it("preserves the same request, fee state, invoice, and payment linkage across edits and withdrawal", async () => {
    const outsideWindow = new Date(READY_TIME.getTime() + 30 * DAY_MS + 1);
    const { world, order, request } = await submittedWorld(
      "rev-linkage",
      { text: "نیازمند هزینه" },
      outsideWindow,
    );
    expect(request.feeRequired).toBe(true);
    const invoice = seededInvoice(order.id, request.id);
    const payment = seededPayment(order.id, request.id);
    await world.paymentsRepository.insertInvoice(invoice);
    world.paymentsRepository.seedPayment(payment);
    const invoiceBefore = world.paymentsRepository.snapshot().invoices;
    const paymentsBefore = world.paymentsRepository.snapshot().payments;

    const edited = await world.revisions.updateContent(request.id, {
      text: "متن ویرایش‌شده",
    });
    expect(edited.id).toBe(request.id);
    expect(edited.feeRequired).toBe(true);
    expect(world.paymentsRepository.snapshot().invoices).toEqual(invoiceBefore);
    expect(world.paymentsRepository.snapshot().payments).toEqual(paymentsBefore);

    const withdrawn = await world.revisions.withdraw(request.id);
    expect(withdrawn).toMatchObject({
      id: request.id,
      status: "withdrawn",
      withdrawnAt: outsideWindow,
      feeRequired: true,
    });
    expect(world.paymentsRepository.snapshot().invoices).toEqual(invoiceBefore);
    expect(world.paymentsRepository.snapshot().payments).toEqual(paymentsBefore);
    expect((await world.payments.listForOrder(order.id)).map((row: any) => row.id)).toEqual([
      payment.id,
    ]);
    expect(await world.revisions.findActiveForOrder(order.id)).toBeNull();
  });
});
