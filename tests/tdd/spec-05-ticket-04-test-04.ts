import { describe, expect, it } from "vitest";
import {
  createRevisionFeeWorld,
  dataSnapshot,
  hasPaymentAnomaly,
  revisionFeePayments,
  sendSuccessfulPayment,
} from "./spec-05-ticket-04-harness";

describe("spec-05-ticket-04 unknown invoice or request observations", () => {
  it("logs and ignores an observation whose payload matches no invoice", async () => {
    const { world, order } = await createRevisionFeeWorld(
      "revision-fee-unknown-payload",
      { withInvoice: false },
    );
    const before = dataSnapshot(world);
    const messagesBefore = structuredClone(world.gateway.messages);

    await sendSuccessfulPayment(world, {
      invoicePayload: "os:invoice:does-not-exist",
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-revision-fee-unknown-payload",
    });

    expect(dataSnapshot(world)).toEqual(before);
    expect(await revisionFeePayments(world, order.id)).toEqual([]);
    expect(world.gateway.messages).toEqual(messagesBefore);
    expect(hasPaymentAnomaly(world)).toBe(true);
    const anomaly = world.logger.records.find((record) =>
      record.args.some(
        (arg) =>
          arg !== null &&
          typeof arg === "object" &&
          (arg as any).event === "payment_anomaly",
      ),
    );
    expect(anomaly).toBeDefined();
    expect(JSON.stringify(anomaly!.args)).toContain("os:invoice:does-not-exist");
  });

  it("logs and ignores a revision_fee invoice whose Revision Request does not exist", async () => {
    const { world, order, invoice } = await createRevisionFeeWorld(
      "revision-fee-missing-request",
      { invoiceOverrides: { revisionRequestId: "revision-does-not-exist" } },
    );
    const before = dataSnapshot(world);
    const messagesBefore = structuredClone(world.gateway.messages);

    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-revision-fee-missing-request",
    });

    expect(dataSnapshot(world)).toEqual(before);
    expect(await revisionFeePayments(world, order.id)).toEqual([]);
    expect(world.gateway.messages).toEqual(messagesBefore);
    expect(hasPaymentAnomaly(world)).toBe(true);
  });

  it("logs and ignores a revision_fee invoice that references no Revision Request", async () => {
    const { world, order, invoice } = await createRevisionFeeWorld(
      "revision-fee-null-request",
      { invoiceOverrides: { revisionRequestId: null } },
    );
    const before = dataSnapshot(world);
    const messagesBefore = structuredClone(world.gateway.messages);

    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-revision-fee-null-request",
    });

    expect(dataSnapshot(world)).toEqual(before);
    expect(await revisionFeePayments(world, order.id)).toEqual([]);
    expect(world.gateway.messages).toEqual(messagesBefore);
    expect(hasPaymentAnomaly(world)).toBe(true);
  });
});
