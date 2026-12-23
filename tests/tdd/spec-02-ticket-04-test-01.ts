import { describe, expect, it } from "vitest";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import {
  ALL_STATES,
  CUSTOMER_PHONE,
  FakeOrdersRepository,
  FIXED_NOW,
  LATER_NOW,
  OTHER_CUSTOMER_PHONE,
  makeOrder,
} from "./spec-02-ticket-04-harness";

function setup() {
  const repository = new FakeOrdersRepository();
  let now = FIXED_NOW;
  const clock = { now: () => now };
  let nextId = 0;
  const idSource = {
    next: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
  };
  const orders = createOrders({
    repository,
    pricing: createPricing(),
    clock,
    idSource,
  });
  return {
    repository,
    orders,
    setNow: (value: Date) => {
      now = value;
    },
  };
}

describe("spec-02-ticket-04 Orders guarded Draft cancellation", () => {
  it("cancels a Draft with cancellation time, preserves its details, and frees the Active Order slot", async () => {
    const { orders, setNow } = setup();
    const draft = await orders.createDraft(CUSTOMER_PHONE);
    await orders.updateDraft(draft.id, {
      university: "دانشگاه علوم پزشکی تهران",
      title: "عنوان پیش‌نویس",
    });
    setNow(LATER_NOW);

    const cancelled = await orders.cancel(draft.id, "customer");

    expect(cancelled).toMatchObject({
      id: draft.id,
      customerPhone: CUSTOMER_PHONE,
      state: "cancelled",
      university: "دانشگاه علوم پزشکی تهران",
      title: "عنوان پیش‌نویس",
      cancelledAt: LATER_NOW,
      updatedAt: LATER_NOW,
    });
    expect(await orders.get(draft.id)).toEqual(cancelled);
    expect(await orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
    expect(await orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(1);

    const nextDraft = await orders.createDraft(CUSTOMER_PHONE);
    expect(nextDraft.state).toBe("draft");
    expect(nextDraft.id).not.toBe(draft.id);
    expect(await orders.findActiveForCustomer(CUSTOMER_PHONE)).toMatchObject({
      id: nextDraft.id,
    });
    expect(await orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(2);
  });

  for (const state of ALL_STATES.filter((candidate) => candidate !== "draft")) {
    it(`rejects Customer cancellation of a ${state} Order with INVALID_STATE_TRANSITION and no change`, async () => {
      const { repository, orders } = setup();
      const order = makeOrder({
        id: `order-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state,
        cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
      });
      repository.seed(order);
      const snapshot = repository.snapshot();

      await expect(orders.cancel(order.id, "customer")).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
      });

      expect(repository.snapshot()).toEqual(snapshot);
      expect((await orders.get(order.id))?.state).toBe(state);
    });
  }

  it("reports an unknown Order id with ORDER_NOT_FOUND", async () => {
    const { orders } = setup();

    await expect(orders.cancel("missing-order", "customer")).rejects.toMatchObject({
      code: "ORDER_NOT_FOUND",
    });
  });
});

describe("spec-02-ticket-04 Orders list and detail queries", () => {
  it("lists all and only the Customer's Orders across states and returns a full Order detail", async () => {
    const { repository, orders } = setup();
    const ownOrders = [
      makeOrder({ id: "own-draft", customerPhone: CUSTOMER_PHONE, state: "draft" }),
      makeOrder({ id: "own-delivered", customerPhone: CUSTOMER_PHONE, state: "delivered" }),
      makeOrder({
        id: "own-cancelled",
        customerPhone: CUSTOMER_PHONE,
        state: "cancelled",
        cancelledAt: LATER_NOW,
      }),
    ];
    const otherOrder = makeOrder({
      id: "other-order",
      customerPhone: OTHER_CUSTOMER_PHONE,
      state: "delivered",
      title: "عنوان مشتری دیگر",
    });
    for (const order of [...ownOrders, otherOrder]) repository.seed(order);

    const listed = await orders.listForCustomer(CUSTOMER_PHONE);
    expect(new Set(listed.map((order) => order.id))).toEqual(
      new Set(ownOrders.map((order) => order.id)),
    );

    const detail = await orders.get("own-delivered");
    expect(detail).toMatchObject({
      id: "own-delivered",
      customerPhone: CUSTOMER_PHONE,
      state: "delivered",
      university: "دانشگاه تهران",
      degree: "professional_doctorate",
      major: "medicine",
      title: "عنوان پیشنهادی",
      rush: false,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    expect(await orders.get("other-order")).toMatchObject({ id: "other-order" });
  });
});
