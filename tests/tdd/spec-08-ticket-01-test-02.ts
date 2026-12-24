import { describe, expect, it } from "vitest";
import { createOrders } from "../../src/modules/ordering/index";
import {
  FIXED_NOW,
  FakeOrdersRepository,
  FakePricingRepository,
  createPricingFor,
  makeClock,
  makeIdSource,
  makeOrder,
} from "./spec-08-ticket-01-harness";

function setup() {
  const repository = new FakeOrdersRepository();
  const pricingRepository = new FakePricingRepository();
  const pricing = createPricingFor(pricingRepository);
  const clock = makeClock();
  const idSource = makeIdSource();
  const orders = createOrders({ repository, pricing, clock, idSource } as any);
  return { repository, pricingRepository, pricing, clock, idSource, orders };
}

describe("spec-08-ticket-01 Order quote version readback and invariants", () => {
  it("creates a Draft with quoteVersion and the whole quote absent", async () => {
    const { orders, repository } = setup();

    const order = await orders.createDraft("+989120000201");

    expect(order).toMatchObject({
      state: "draft",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    const readback = await repository.getById(order.id);
    expect(readback?.quoteVersion).toBeNull();
  });

  it("reads back a legacy quoted Order linked to version 1 with its Rush choice and split preserved", async () => {
    const { orders, repository } = setup();
    const legacy = makeOrder({
      id: "00000000-0000-4000-8000-000000000301",
      state: "awaiting_acceptance",
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    repository.seed(legacy);

    const readback = await orders.get(legacy.id);
    expect(readback).toMatchObject({
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });

    const retitled = await orders.updateTitle(legacy.id, "عنوان تازه");
    expect(retitled).toMatchObject({
      title: "عنوان تازه",
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
  });

  it("preserves unquoted Drafts and unquoted Cancelled Orders without inventing a quote", async () => {
    const { orders, repository } = setup();
    const draft = makeOrder({
      id: "00000000-0000-4000-8000-000000000302",
      customerPhone: "+989120000202",
      state: "draft",
      university: "دانشگاه شهید بهشتی",
      degree: null,
      major: null,
      title: null,
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    const cancelled = makeOrder({
      id: "00000000-0000-4000-8000-000000000303",
      customerPhone: "+989120000203",
      state: "cancelled",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
      cancelledAt: new Date("2026-02-03T00:00:00.000Z"),
    });
    repository.seed(draft);
    repository.seed(cancelled);

    expect(await orders.get(draft.id)).toMatchObject({
      state: "draft",
      university: "دانشگاه شهید بهشتی",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(await orders.get(cancelled.id)).toMatchObject({
      state: "cancelled",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
  });

  it("freezes the current quote version together with the Rush choice and both halves when intake completes", async () => {
    const { orders } = setup();
    const draft = await orders.createDraft("+989120000204");

    await orders.updateDraft(draft.id, { university: "دانشگاه تهران" });
    await orders.updateDraft(draft.id, { degree: "professional_doctorate" });
    await orders.updateDraft(draft.id, { major: "medicine" });
    await orders.updateDraft(draft.id, { title: "عنوان پیشنهادی" });
    const quoted = await orders.updateDraft(draft.id, { rush: true });

    expect(quoted).toMatchObject({
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    expect(await orders.get(draft.id)).toMatchObject({
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
  });

  it("refuses to record a Deposit for a Draft whose quote lacks a version", async () => {
    const { orders, repository } = setup();
    const broken = makeOrder({
      id: "00000000-0000-4000-8000-000000000304",
      customerPhone: "+989120000205",
      state: "draft",
      rush: false,
      quoteVersion: null,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    repository.seedRaw(broken);

    await expect(
      orders.recordDepositSettled(broken.id),
    ).rejects.toMatchObject({ code: "ORDER_INCOMPLETE" });
    expect((await orders.get(broken.id))?.state).toBe("draft");
  });

  it("does not let a non-Draft Order persist with a partial quote quartet", async () => {
    const { orders, repository } = setup();
    const broken = makeOrder({
      id: "00000000-0000-4000-8000-000000000305",
      customerPhone: "+989120000206",
      state: "awaiting_acceptance",
      rush: false,
      quoteVersion: null,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    repository.seedRaw(broken);

    await expect(orders.updateTitle(broken.id, "عنوان جدید")).rejects.toThrow();
    const readback = await repository.getById(broken.id);
    expect(readback?.quoteVersion).toBeNull();
    expect(readback?.totalStars).toBe(800);
  });
});
