import { describe, expect, it } from "vitest";
import {
  createRevisionFeeWorld,
  customerReplyTextSince,
  dataSnapshot,
  expectPersianFeeReply,
  revisionFeePayments,
  sendSuccessfulPayment,
} from "./spec-05-ticket-04-harness";

describe("spec-05-ticket-04 Revision Fee settlement rollback consistency", () => {
  it("rolls back the Payment and applied marker when marking the Payment applied fails, then succeeds on redelivery", async () => {
    const { world, order, request, invoice } = await createRevisionFeeWorld(
      "revision-fee-rollback-apply",
    );
    const originalUpdatePayment =
      world.paymentsRepository.updatePayment.bind(world.paymentsRepository);
    world.paymentsRepository.updatePayment = async () => {
      throw new Error("simulated applied marker failure");
    };
    const before = dataSnapshot(world);
    const messagesBefore = structuredClone(world.gateway.messages);

    await expect(
      sendSuccessfulPayment(world, {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        currency: "XTR",
        chargeId: "tg-revision-fee-rollback-apply",
        updateId: 1,
      }),
    ).rejects.toBeInstanceOf(Error);

    expect(dataSnapshot(world)).toEqual(before);
    expect(await revisionFeePayments(world, order.id)).toEqual([]);
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request.id,
      }),
    ).toBeNull();
    expect(world.gateway.messages).toEqual(messagesBefore);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "submitted",
      feeRequired: true,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");

    world.paymentsRepository.updatePayment = originalUpdatePayment;
    const mark = world.gateway.messages.length;
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-revision-fee-rollback-apply",
      updateId: 2,
    });

    const payments = await revisionFeePayments(world, order.id);
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({
      orderId: order.id,
      revisionRequestId: request.id,
      purpose: "revision_fee",
      amountStars: 100,
      telegramPaymentChargeId: "tg-revision-fee-rollback-apply",
      appliedAt: expect.any(Date),
      refundedAt: null,
    });
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request.id,
      }),
    ).toEqual(payments[0]);
    const reply = await customerReplyTextSince(world, mark);
    expectPersianFeeReply(reply);
  });
});
