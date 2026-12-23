import { describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  PAID_FEE_STATE,
  REFUNDED_FEE_STATE,
  UNPAID_FEE_STATE,
  getRevisionsPage,
  getWithSession,
  listItemContaining,
  loggedInWorld,
  makeRevisionFeePayment,
  makeRevisionWithStatus,
  makeStateOrder,
  seedRevision,
} from "./spec-06-ticket-01-harness";

function feeOrder(id: string) {
  return makeStateOrder("delivered", {
    id,
    title: `سفارش هزینه بازنگری ${id}`,
  });
}

function feeRevision(orderId: string, id: string) {
  const contentText = `متن درخواست بازنگری ${id}`;
  return {
    contentText,
    request: makeRevisionWithStatus(orderId, "submitted", {
      id,
      contentText,
      feeRequired: true,
    }),
  };
}

describe("spec-06-ticket-01 Manager revision surfaces Revision Fee payment state", () => {
  it("shows unpaid and paid Revision Fee state for each Request in the revisions queue and Order detail", async () => {
    const unpaidOrder = feeOrder("order-rev-fee-unpaid");
    const paidOrder = feeOrder("order-rev-fee-paid");
    const unpaid = feeRevision(unpaidOrder.id, "revision-fee-unpaid");
    const paid = feeRevision(paidOrder.id, "revision-fee-paid");
    const paidPayment = makeRevisionFeePayment(paidOrder.id, paid.request.id, {
      id: "payment-rev-fee-paid",
      telegramPaymentChargeId: "tg-charge-rev-fee-paid",
      providerPaymentChargeId: "provider-rev-fee-paid",
      appliedAt: NOW,
      refundedAt: null,
    });

    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [unpaidOrder, paidOrder],
      payments: [paidPayment],
    });
    seedRevision(world, unpaid.request);
    seedRevision(world, paid.request);

    const queue = await getRevisionsPage(world, login.rawSessionToken);
    expect(queue.statusCode).toBe(200);
    const unpaidQueueItem = listItemContaining(queue.body, unpaidOrder.id);
    const paidQueueItem = listItemContaining(queue.body, paidOrder.id);
    expect(unpaidQueueItem).toMatch(UNPAID_FEE_STATE);
    expect(paidQueueItem).toMatch(PAID_FEE_STATE);

    const unpaidDetail = await getWithSession(
      world.app,
      `/manager/orders/${unpaidOrder.id}`,
      login.rawSessionToken,
    );
    const paidDetail = await getWithSession(
      world.app,
      `/manager/orders/${paidOrder.id}`,
      login.rawSessionToken,
    );
    expect(unpaidDetail.statusCode).toBe(200);
    expect(paidDetail.statusCode).toBe(200);
    expect(
      listItemContaining(unpaidDetail.body, unpaid.contentText),
    ).toMatch(UNPAID_FEE_STATE);
    expect(listItemContaining(paidDetail.body, paid.contentText)).toMatch(
      PAID_FEE_STATE,
    );
  });

  it("shows a refunded Revision Fee as refunded or unpaid on the revisions queue and Order detail", async () => {
    const order = feeOrder("order-rev-fee-refunded");
    const revision = feeRevision(order.id, "revision-fee-refunded");
    const refundedPayment = makeRevisionFeePayment(order.id, revision.request.id, {
      id: "payment-rev-fee-refunded",
      telegramPaymentChargeId: "tg-charge-rev-fee-refunded",
      providerPaymentChargeId: "provider-rev-fee-refunded",
      appliedAt: NOW,
      refundedAt: LATER,
    });

    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
      payments: [refundedPayment],
    });
    seedRevision(world, revision.request);

    const queue = await getRevisionsPage(world, login.rawSessionToken);
    expect(queue.statusCode).toBe(200);
    expect(listItemContaining(queue.body, order.id)).toMatch(
      REFUNDED_FEE_STATE,
    );

    const detail = await getWithSession(
      world.app,
      `/manager/orders/${order.id}`,
      login.rawSessionToken,
    );
    expect(detail.statusCode).toBe(200);
    expect(listItemContaining(detail.body, revision.contentText)).toMatch(
      REFUNDED_FEE_STATE,
    );
  });
});
