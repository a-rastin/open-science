import { describe, expect, it } from "vitest";
import {
  FakeDeliverables,
  FakePricingRepository,
  FakeRevisionsRepository,
  FIXED_NOW,
  createPricingFor,
  createRevisionsFor,
  makeOrder,
  makeOrderLookup,
  makeRevision,
} from "./spec-08-ticket-01-harness";

function setup(options: {
  firstDeliveredAt?: Date | null;
  pricingRepository?: FakePricingRepository;
} = {}) {
  const order = makeOrder();
  const revisionsRepository = new FakeRevisionsRepository();
  const deliverables = new FakeDeliverables();
  if (options.firstDeliveredAt !== undefined) {
    deliverables.firstDelivered.set(order.id, options.firstDeliveredAt);
  }
  const pricingRepository = options.pricingRepository ?? new FakePricingRepository();
  const pricing = createPricingFor(pricingRepository);
  const revisions = createRevisionsFor({
    revisionsRepository,
    orders: makeOrderLookup({ [order.id]: order }),
    deliverables,
    pricing,
  });
  return { order, revisionsRepository, deliverables, pricingRepository, pricing, revisions };
}

describe("spec-08-ticket-01 Revision fee version readback and invariants", () => {
  it("reads back a legacy chargeable Revision Request assessed at 100 Stars and version 1", async () => {
    const { revisions, revisionsRepository } = setup();
    const legacy = makeRevision({
      id: "00000000-0000-4000-8000-000000000401",
      feeRequired: true,
      feeStars: 100,
      feeVersion: 1,
    });
    revisionsRepository.seed(legacy);

    const readback = await revisions.get(legacy.id);
    expect(readback).toMatchObject({
      feeRequired: true,
      feeStars: 100,
      feeVersion: 1,
    });

    const edited = await revisions.updateContent(legacy.id, { text: "متن ویرایش‌شده" });
    expect(edited).toMatchObject({
      feeRequired: true,
      feeStars: 100,
      feeVersion: 1,
    });
  });

  it("leaves an unassessed eligible Revision Request with neither fee nor version", async () => {
    const { order, revisions } = setup({
      firstDeliveredAt: new Date(FIXED_NOW.getTime() - 24 * 60 * 60 * 1000),
    });

    const submitted = await revisions.submit(order.id, { text: "درخواست بازنگری" });

    expect(submitted.feeRequired).toBe(false);
    expect(submitted.feeStars).toBeNull();
    expect(submitted.feeVersion).toBeNull();
  });

  it("freezes the current Revision Fee and version together on chargeable submission", async () => {
    const pricingRepository = new FakePricingRepository();
    pricingRepository.seedVersion({
      version: 2,
      professionalBase: 900,
      clinicalBase: 1000,
      rushSurcharge: 150,
      revisionFee: 125,
      publishedAt: new Date("2026-02-10T12:00:00.000Z"),
      managerChatId: "700001",
      formId: "00000000-0000-4000-8000-000000000902",
    });
    pricingRepository.setCurrent(2);
    const { order, revisions } = setup({ pricingRepository });

    const submitted = await revisions.submit(order.id, { text: "درخواست بازنگری" });

    expect(submitted).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });
  });

  it("assesses fee and version together once and keeps them immutable through later retries", async () => {
    const pricingRepository = new FakePricingRepository();
    pricingRepository.seedVersion({
      version: 2,
      professionalBase: 900,
      clinicalBase: 1000,
      rushSurcharge: 150,
      revisionFee: 125,
      publishedAt: new Date("2026-02-10T12:00:00.000Z"),
      managerChatId: "700001",
      formId: "00000000-0000-4000-8000-000000000903",
    });
    pricingRepository.setCurrent(2);
    const { order, revisions, revisionsRepository } = setup({ pricingRepository });
    const unassessed = makeRevision({
      id: "00000000-0000-4000-8000-000000000402",
      orderId: order.id,
      feeRequired: false,
      feeStars: null,
      feeVersion: null,
    });
    revisionsRepository.seed(unassessed);

    const assessed = await revisions.markFeeRequired(unassessed.id);
    expect(assessed).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });

    pricingRepository.seedVersion({
      version: 3,
      professionalBase: 900,
      clinicalBase: 1000,
      rushSurcharge: 150,
      revisionFee: 135,
      publishedAt: new Date("2026-03-10T12:00:00.000Z"),
      managerChatId: "700001",
      formId: "00000000-0000-4000-8000-000000000904",
    });
    pricingRepository.setCurrent(3);

    const retried = await revisions.markFeeRequired(unassessed.id);
    expect(retried).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });
    expect(await revisions.get(unassessed.id)).toMatchObject({
      feeRequired: true,
      feeStars: 125,
      feeVersion: 2,
    });
  });
});
