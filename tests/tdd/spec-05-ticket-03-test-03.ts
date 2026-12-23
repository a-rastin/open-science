import { describe, expect, it } from "vitest";
import {
  createRevisionFeeCheckoutWorld,
  dataSnapshot,
  rejectPreCheckout,
} from "./spec-05-ticket-03-harness";

const AMOUNT_PATTERN = /مبلغ|ستاره|مطابقت/;
const CURRENCY_PATTERN = /واحد|ارز|ستاره|XTR/;
const STATUS_PATTERN = /وضعیت|امکان|مجاز|قابل/;
const REVISION_PATTERN = /بازنگری|درخواست/;

describe("spec-05-ticket-03 Revision Fee pre-checkout amount, currency, and request eligibility rejections", () => {
  it("rejects a mismatched or non-whole Stars amount with a Persian reason and no state changes", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-amount-mismatch",
    );

    for (const [index, totalAmount] of [99, 101, 0, 100.5].entries()) {
      await rejectPreCheckout(
        world,
        {
          invoicePayload: invoice.payload,
          totalAmount,
          preCheckoutQueryId: `pcq-revision-fee-amount-${index}`,
        },
        AMOUNT_PATTERN,
      );
    }
  });

  it("rejects an observed non-100-Star amount even when it matches a non-100-Star revision_fee invoice", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-non-100-invoice",
      { invoiceOverrides: { amountStars: 50 } },
    );
    expect(invoice.amountStars).toBe(50);

    await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 50,
        preCheckoutQueryId: "pcq-revision-fee-non-100-invoice",
      },
      AMOUNT_PATTERN,
    );
  });

  it("rejects a non-XTR currency with a Persian reason and no state changes", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-currency-mismatch",
    );

    for (const [index, currency] of ["USD", "xtr", "EUR"].entries()) {
      await rejectPreCheckout(
        world,
        {
          invoicePayload: invoice.payload,
          totalAmount: 100,
          currency,
          preCheckoutQueryId: `pcq-revision-fee-currency-${index}`,
        },
        CURRENCY_PATTERN,
      );
    }
  });

  for (const status of ["confirmed", "fulfilled", "withdrawn"] as const) {
    it(`rejects when the Revision Request is ${status} with a Persian reason and no state changes`, async () => {
      const { world, request, invoice } = await createRevisionFeeCheckoutWorld(
        `revision-fee-status-${status}`,
        { requestOverrides: { status } },
      );
      const before = dataSnapshot(world);

      await rejectPreCheckout(
        world,
        {
          invoicePayload: invoice.payload,
          totalAmount: 100,
          preCheckoutQueryId: `pcq-revision-fee-status-${status}`,
        },
        REVISION_PATTERN,
      );
      const answer = world.gateway.preCheckoutAnswers.at(-1);
      expect(answer.errorMessage).toMatch(STATUS_PATTERN);
      expect(await world.revisions.get(request.id)).toMatchObject({
        status,
        feeRequired: true,
      });
      expect(dataSnapshot(world)).toEqual(before);
    });
  }

  it("rejects a Submitted Revision Request with fee_required false with a Persian reason and no state changes", async () => {
    const { world, request, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-not-required",
      { requestOverrides: { feeRequired: false } },
    );
    const before = dataSnapshot(world);

    await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        preCheckoutQueryId: "pcq-revision-fee-not-required",
      },
      /رایگان/,
    );
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "submitted",
      feeRequired: false,
    });
    expect(dataSnapshot(world)).toEqual(before);
  });
});
