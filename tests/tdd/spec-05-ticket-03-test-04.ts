import { describe, expect, it } from "vitest";
import {
  OUTSIDE_WINDOW,
  createRevisionFeeCheckoutWorld,
  dataSnapshot,
  makeRevisionFeePayment,
  rejectPreCheckout,
} from "./spec-05-ticket-03-harness";

const ALREADY_PAID_PATTERN = /بازنگری|هزینه/;
const PAID_RECORD_PATTERN = /پرداخت|ثبت/;

describe("spec-05-ticket-03 Revision Fee pre-checkout already-paid rejection", () => {
  it("rejects when an applied unrefunded Revision Fee Payment already exists for the request, changes nothing, and names the Revision Fee in Persian", async () => {
    const { world, order, request, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-already-paid",
    );
    const applied = makeRevisionFeePayment(order.id, request.id, {
      id: "revision-fee-already-applied",
      appliedAt: OUTSIDE_WINDOW,
      refundedAt: null,
    });
    world.paymentsRepository.seedPayment(applied);
    const before = dataSnapshot(world);

    const answer = await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        preCheckoutQueryId: "pcq-revision-fee-already-paid",
      },
      ALREADY_PAID_PATTERN,
    );
    expect(answer.errorMessage).toMatch(PAID_RECORD_PATTERN);
    expect(answer.errorMessage).not.toMatch(/رایگان/);
    expect(dataSnapshot(world)).toEqual(before);
    expect(await world.payments.listForOrder(order.id)).toEqual([applied]);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "submitted",
      feeRequired: true,
    });
  });

  it("rejects an applied unrefunded Revision Fee Payment repeatedly with consistent answers and no state changes", async () => {
    const { world, order, request, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-already-paid-repeat",
    );
    world.paymentsRepository.seedPayment(
      makeRevisionFeePayment(order.id, request.id, {
        id: "revision-fee-already-applied-repeat",
        appliedAt: OUTSIDE_WINDOW,
        refundedAt: null,
      }),
    );
    const before = dataSnapshot(world);

    for (const queryId of ["pcq-revision-fee-paid-1", "pcq-revision-fee-paid-2"]) {
      await rejectPreCheckout(
        world,
        {
          invoicePayload: invoice.payload,
          totalAmount: 100,
          preCheckoutQueryId: queryId,
        },
        ALREADY_PAID_PATTERN,
      );
    }

    const answers = world.gateway.preCheckoutAnswers;
    expect(answers).toHaveLength(2);
    expect(answers[0]).toMatchObject({
      preCheckoutQueryId: "pcq-revision-fee-paid-1",
      ok: false,
    });
    expect(answers[1]).toMatchObject({
      preCheckoutQueryId: "pcq-revision-fee-paid-2",
      ok: false,
    });
    expect(answers[0].errorMessage).toBe(answers[1].errorMessage);
    expect(dataSnapshot(world)).toEqual(before);
  });
});
