import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  OUTSIDE_WINDOW,
  createRevisionFeeWorld,
  dataSnapshot,
  hasPaymentAnomaly,
  makeRevisionFeePayment,
  revisionFeePayments,
  sendSuccessfulPayment,
} from "./spec-05-ticket-04-harness";

async function expectUnattachedPayment(
  id: string,
  setup: Parameters<typeof createRevisionFeeWorld>[1],
  input: Parameters<typeof sendSuccessfulPayment>[1],
  expected: Record<string, any>,
) {
  const { world, order, request, invoice } = await createRevisionFeeWorld(
    id,
    setup,
  );
  const before = dataSnapshot(world);
  const messagesBefore = structuredClone(world.gateway.messages);

  await sendSuccessfulPayment(world, {
    invoicePayload: invoice.payload,
    ...input,
  });

  const payments = await revisionFeePayments(world, order.id);
  expect(payments).toHaveLength(1);
  expect(payments[0]).toMatchObject({
    id: expect.any(String),
    orderId: order.id,
    revisionRequestId: request.id,
    purpose: "revision_fee",
    telegramUserId: CUSTOMER_USER,
    paidAt: OUTSIDE_WINDOW,
    appliedAt: null,
    refundedAt: null,
    createdAt: OUTSIDE_WINDOW,
    ...expected,
  });
  expect(
    await world.payments.findApplied({
      orderId: order.id,
      purpose: "revision_fee",
      revisionRequestId: request.id,
    }),
  ).toBeNull();
  expect(world.ordersRepository.snapshot()).toEqual(before.orders);
  expect(world.deliverablesRepository.snapshot()).toEqual(before.deliverables);
  expect(world.revisionsRepository.snapshot()).toEqual(before.revisions);
  expect(world.scheduler.snapshot()).toEqual(before.scheduler);
  expect(world.conversations.snapshot()).toEqual(before.conversations);
  expect(world.gateway.messages).toEqual(messagesBefore);
  expect(hasPaymentAnomaly(world)).toBe(true);
  return { world, order, request, payment: payments[0] };
}

describe("spec-05-ticket-04 unattached Revision Fee settlements", () => {
  for (const status of ["confirmed", "fulfilled", "withdrawn"] as const) {
    it(`records an unattached Revision Fee Payment and logs an anomaly when the request is ${status}`, async () => {
      await expectUnattachedPayment(
        `revision-fee-late-${status}`,
        { requestOverrides: { status } },
        {
          totalAmount: 100,
          currency: "XTR",
          chargeId: `tg-revision-fee-late-${status}`,
          chatId: CUSTOMER_CHAT,
        },
        {
          amountStars: 100,
          telegramPaymentChargeId: `tg-revision-fee-late-${status}`,
          providerPaymentChargeId: `provider-tg-revision-fee-late-${status}`,
        },
      );
    });
  }

  it("records an unattached Revision Fee Payment and logs an anomaly when the Submitted request no longer requires a fee", async () => {
    await expectUnattachedPayment(
      "revision-fee-not-required-settlement",
      { requestOverrides: { feeRequired: false } },
      {
        totalAmount: 100,
        currency: "XTR",
        chargeId: "tg-revision-fee-not-required",
      },
      {
        amountStars: 100,
        telegramPaymentChargeId: "tg-revision-fee-not-required",
      },
    );
  });

  it("records mismatched observed amounts unattached with the observed amount and logs an anomaly", async () => {
    for (const totalAmount of [99, 101, 0]) {
      await expectUnattachedPayment(
        `revision-fee-amount-mismatch-${totalAmount}`,
        {},
        {
          totalAmount,
          currency: "XTR",
          chargeId: `tg-revision-fee-amount-${totalAmount}`,
        },
        {
          amountStars: totalAmount,
          telegramPaymentChargeId: `tg-revision-fee-amount-${totalAmount}`,
        },
      );
    }
  });

  it("records mismatched currency observations unattached and logs an anomaly", async () => {
    for (const [index, currency] of ["USD", "xtr"].entries()) {
      await expectUnattachedPayment(
        `revision-fee-currency-mismatch-${index}`,
        {},
        {
          totalAmount: 100,
          currency,
          chargeId: `tg-revision-fee-currency-${index}`,
        },
        {
          amountStars: 100,
          telegramPaymentChargeId: `tg-revision-fee-currency-${index}`,
        },
      );
    }
  });

  it("records a new Revision Fee Payment unattached when an applied unrefunded Revision Fee Payment already exists", async () => {
    const worldId = "revision-fee-already-applied";
    const existing = makeRevisionFeePayment(
      worldId,
      `revision-${worldId}`,
      {
        id: "existing-applied-revision-fee",
        telegramPaymentChargeId: "tg-existing-revision-fee",
        appliedAt: OUTSIDE_WINDOW,
        refundedAt: null,
      },
    );
    const { world, order, request, invoice } = await createRevisionFeeWorld(
      worldId,
      { payments: [existing] },
    );
    const before = dataSnapshot(world);
    const messagesBefore = structuredClone(world.gateway.messages);

    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-new-revision-fee-after-applied",
    });

    const payments = await revisionFeePayments(world, order.id);
    expect(payments).toHaveLength(2);
    expect(
      payments.find((payment: any) => payment.id === existing.id),
    ).toEqual(existing);
    expect(
      payments.find(
        (payment: any) =>
          payment.telegramPaymentChargeId ===
          "tg-new-revision-fee-after-applied",
      ),
    ).toMatchObject({
      orderId: order.id,
      revisionRequestId: request.id,
      purpose: "revision_fee",
      amountStars: 100,
      appliedAt: null,
      refundedAt: null,
      paidAt: OUTSIDE_WINDOW,
    });
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request.id,
      }),
    ).toEqual(existing);
    expect(world.ordersRepository.snapshot()).toEqual(before.orders);
    expect(world.deliverablesRepository.snapshot()).toEqual(before.deliverables);
    expect(world.revisionsRepository.snapshot()).toEqual(before.revisions);
    expect(world.scheduler.snapshot()).toEqual(before.scheduler);
    expect(world.gateway.messages).toEqual(messagesBefore);
    expect(hasPaymentAnomaly(world)).toBe(true);
  });
});
