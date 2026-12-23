import { describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  expectPersianMessage,
  feePaymentJobsFor,
  feePaymentMessagesFor,
  revisionFeeInvoicesFor,
  setupRefundedRevisionFeeWorld,
  sendSuccessfulPayment,
} from "./spec-06-ticket-03-harness";

const TURNAROUND_MS = 4 * 24 * 60 * 60 * 1000;

describe("spec-06-ticket-03 refunded Revision Fee confirmation and replacement payment", () => {
  it("rejects confirmation with REVISION_FEE_UNPAID, keeps the request Submitted and fee unpaid, and re-sends the fee message", async () => {
    const { world, order, revision, invoice, refundedPayment } =
      await setupRefundedRevisionFeeWorld("confirm-resend");

    const messagesBefore = feePaymentMessagesFor(world, invoice).length;
    const jobsBefore = feePaymentJobsFor(world, invoice).length;

    let caught: any;
    try {
      await world.operations.confirmRevision(revision.id);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeTruthy();
    expect(caught.code).toBe("REVISION_FEE_UNPAID");
    expectPersianMessage(String(caught.message));

    expect(await world.revisions.get(revision.id)).toMatchObject({
      id: revision.id,
      status: "submitted",
      feeRequired: true,
      chargeKind: null,
      confirmedAt: null,
      turnaroundDeadlineAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: revision.id,
      }),
    ).toBeNull();
    expect(await world.payments.listForOrder(order.id)).toEqual([
      refundedPayment,
    ]);
    expect(revisionFeeInvoicesFor(world, order.id)).toHaveLength(1);

    const messagesAfter = feePaymentMessagesFor(world, invoice).length;
    const jobsAfter = feePaymentJobsFor(world, invoice).length;
    expect(
      messagesAfter > messagesBefore || jobsAfter > jobsBefore,
      "expected confirmation to re-send the existing Revision Fee payment message",
    ).toBe(true);
  });

  it("permits a replacement successful Revision Fee payment after refund, applies it on a new Payment row, reuses the invoice, and satisfies confirmation", async () => {
    const { world, order, revision, invoice, refundedPayment } =
      await setupRefundedRevisionFeeWorld("replacement-confirm");
    const invoiceLinksBefore = world.gateway.invoiceLinks.length;
    world.clock.set(LATER);

    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      chargeId: "tg-charge-replacement-confirm-fresh",
      providerChargeId: "provider-replacement-confirm-fresh",
    });

    const rows = await world.payments.listForOrder(order.id);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === refundedPayment.id)).toEqual(
      refundedPayment,
    );
    const replacement = rows.find((row) => row.id !== refundedPayment.id);
    expect(replacement).toMatchObject({
      orderId: order.id,
      revisionRequestId: revision.id,
      purpose: "revision_fee",
      amountStars: 100,
      telegramPaymentChargeId: "tg-charge-replacement-confirm-fresh",
      providerPaymentChargeId: "provider-replacement-confirm-fresh",
      appliedAt: LATER,
      refundedAt: null,
    });
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: revision.id,
      }),
    ).toMatchObject({ id: replacement!.id });

    const invoices = revisionFeeInvoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      id: invoice.id,
      payload: invoice.payload,
      telegramInvoiceLink: invoice.telegramInvoiceLink,
    });
    expect(world.gateway.invoiceLinks.length).toBe(invoiceLinksBefore);

    await world.operations.confirmRevision(revision.id);

    expect(await world.revisions.get(revision.id)).toMatchObject({
      id: revision.id,
      status: "confirmed",
      feeRequired: true,
      chargeKind: "fee",
      confirmedAt: LATER,
      turnaroundDeadlineAt: new Date(LATER.getTime() + TURNAROUND_MS),
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
  });

  it("keeps both the refunded and replacement Payments attached to the Revision Request for audit", async () => {
    const { world, order, revision, invoice, refundedPayment } =
      await setupRefundedRevisionFeeWorld("audit-replacement");
    world.clock.set(LATER);
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      chargeId: "tg-charge-audit-replacement-fresh",
    });

    const rows = await world.payments.listForOrder(order.id);
    expect(rows).toHaveLength(2);
    expect(
      rows.every(
        (row) =>
          row.purpose === "revision_fee" &&
          row.revisionRequestId === revision.id,
      ),
    ).toBe(true);
    expect(
      rows.find((row) => row.id === refundedPayment.id),
    ).toMatchObject({ appliedAt: NOW, refundedAt: NOW });
    expect(
      rows.find((row) => row.id !== refundedPayment.id),
    ).toMatchObject({ appliedAt: LATER, refundedAt: null });
  });
});
