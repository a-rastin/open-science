import { describe, expect, it } from "vitest";
import {
  ALL_STATES,
  CUSTOMER_PHONE,
  LATER_NOW,
  createRuntime,
  createWorld,
  makeOrder,
} from "./spec-02-ticket-04-harness";

const EDITABLE_STATES = ["draft", "awaiting_acceptance"] as const;
const LOCKED_STATES = ALL_STATES.filter(
  (state) => state !== "draft" && state !== "awaiting_acceptance",
);

function seedOrder(
  world: ReturnType<typeof createWorld>,
  overrides: Record<string, any>,
) {
  const order = makeOrder(overrides);
  world.ordersRepository.seed(order);
  return order;
}

describe("spec-02-ticket-05 Orders.updateTitle", () => {
  for (const state of EDITABLE_STATES) {
    it(`updates the Title in ${state}, bumps updatedAt, and preserves every other field`, async () => {
      const world = createWorld();
      const runtime = createRuntime(world);
      const order = seedOrder(world, {
        id: `title-order-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state,
      });
      const replacement = "عنوان ویرایش‌شدهٔ پیشنهاد پژوهشی";
      world.setNow(LATER_NOW);

      const updated = await runtime.orders.updateTitle(order.id, replacement);

      expect(updated).toEqual({
        ...order,
        title: replacement,
        updatedAt: LATER_NOW,
      });
      expect(await runtime.orders.get(order.id)).toEqual(updated);
    });
  }

  it("accepts a Title of exactly 500 characters", async () => {
    const world = createWorld();
    const runtime = createRuntime(world);
    const order = seedOrder(world, {
      id: "title-boundary-500",
      customerPhone: CUSTOMER_PHONE,
      state: "draft",
    });
    const boundary = "ع".repeat(500);

    const updated = await runtime.orders.updateTitle(order.id, boundary);

    expect(updated.title).toBe(boundary);
    expect(updated.title).toHaveLength(500);
    expect((await runtime.orders.get(order.id))?.title).toBe(boundary);
  });

  for (const [label, badTitle] of [
    ["empty", ""],
    ["whitespace-only", "   "],
    ["501 characters", "ع".repeat(501)],
  ] as const) {
    it(`rejects a ${label} Title with INVALID_INPUT and a Persian message without changing the Order`, async () => {
      const world = createWorld();
      const runtime = createRuntime(world);
      const order = seedOrder(world, {
        id: `title-invalid-${label}`,
        customerPhone: CUSTOMER_PHONE,
        state: "draft",
      });
      const before = world.ordersRepository.snapshot();

      await expect(runtime.orders.updateTitle(order.id, badTitle)).rejects.toMatchObject({
        code: "INVALID_INPUT",
        message: expect.stringMatching(/[\u0600-\u06FF]/),
      });

      expect(world.ordersRepository.snapshot()).toEqual(before);
      expect((await runtime.orders.get(order.id))?.title).toBe(order.title);
    });
  }

  for (const state of LOCKED_STATES) {
    it(`rejects Title editing in ${state} with TITLE_LOCKED and a Persian message without changing the Order`, async () => {
      const world = createWorld();
      const runtime = createRuntime(world);
      const order = seedOrder(world, {
        id: `title-locked-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state,
        cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
      });
      const before = world.ordersRepository.snapshot();

      await expect(
        runtime.orders.updateTitle(order.id, "عنوان دیررس"),
      ).rejects.toMatchObject({
        code: "TITLE_LOCKED",
        message: expect.stringMatching(/[\u0600-\u06FF]/),
      });

      expect(world.ordersRepository.snapshot()).toEqual(before);
      expect((await runtime.orders.get(order.id))?.title).toBe(order.title);
    });
  }

  it("reports an unknown Order id with ORDER_NOT_FOUND", async () => {
    const world = createWorld();
    const runtime = createRuntime(world);

    await expect(
      runtime.orders.updateTitle("missing-order", "عنوان"),
    ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
  });
});
