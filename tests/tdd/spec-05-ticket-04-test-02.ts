import { describe, expect, it } from "vitest";
import {
  LATER,
  createRevisionFeeWorld,
  dataSnapshot,
  revisionFeePayments,
  runDueJobs,
  successfulPaymentUpdate,
} from "./spec-05-ticket-04-harness";

describe("spec-05-ticket-04 idempotent Revision Fee observations", () => {
  it("deduplicates repeated successful payment observations by Telegram payment charge id with no duplicate Payment, applied marker, or reply", async () => {
    const { world, order, invoice } = await createRevisionFeeWorld(
      "revision-fee-dedupe",
    );
    const update = successfulPaymentUpdate({
      invoicePayload: invoice.payload,
      totalAmount: 100,
      currency: "XTR",
      chargeId: "tg-revision-fee-dedupe",
      providerChargeId: "provider-revision-fee-dedupe",
      updateId: 1,
    });

    await world.operations.handleUpdate(update);
    await runDueJobs(world);

    const paymentsAfterFirst = await revisionFeePayments(world, order.id);
    expect(paymentsAfterFirst).toHaveLength(1);
    expect(paymentsAfterFirst[0]).toMatchObject({
      telegramPaymentChargeId: "tg-revision-fee-dedupe",
      appliedAt: expect.any(Date),
      refundedAt: null,
    });

    const beforeReplay = dataSnapshot(world);
    const messagesBeforeReplay = structuredClone(world.gateway.messages);
    const loggerBeforeReplay = world.logger.records.length;

    world.clock.set(LATER);
    await world.operations.handleUpdate({ ...update, updateId: 2 });
    await runDueJobs(world);

    expect(await revisionFeePayments(world, order.id)).toEqual(
      paymentsAfterFirst,
    );
    expect(dataSnapshot(world)).toEqual(beforeReplay);
    expect(world.gateway.messages).toEqual(messagesBeforeReplay);
    expect(world.logger.records.length).toBe(loggerBeforeReplay);
  });
});
