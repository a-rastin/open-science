import { describe, expect, it } from "vitest";
import {
  ALL_STATES,
  CHAT,
  CUSTOMER_PHONE,
  OTHER_CUSTOMER_PHONE,
  STATE_LABELS,
  USER_ID,
  buttonLabels,
  collectButtons,
  combinedSurface,
  combinedTextSince,
  createRuntime,
  createWorld,
  findButtonDataContaining,
  hasButtonLabel,
  makeOrder,
  messagesSince,
  sendCallback,
  sendText,
} from "./spec-02-ticket-04-harness";

function callbackData(button: any): string {
  return button.callback_data ?? button.callbackData ?? button.data;
}

describe("spec-02-ticket-04 My Orders list", () => {
  it("lists all and only the verified Customer's Orders with exact Persian state labels", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const ownOrders = ALL_STATES.map((state, index) =>
      makeOrder({
        id: `order-${state}-${index}`,
        customerPhone: CUSTOMER_PHONE,
        state,
        title: `عنوان سفارش ${index + 1}`,
        cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
      }),
    );
    const otherOrder = makeOrder({
      id: "other-customer-order",
      customerPhone: OTHER_CUSTOMER_PHONE,
      state: "delivered",
      title: "عنوان مشتری دیگر",
    });
    for (const order of [...ownOrders, otherOrder]) world.ordersRepository.seed(order);
    const runtime = createRuntime(world);
    const mark = world.gateway.messages.length;

    await sendText(world, runtime, "سفارش‌های من");

    const listMessages = messagesSince(world, mark);
    const surface = combinedSurface(listMessages);
    for (const label of Object.values(STATE_LABELS)) {
      expect(surface).toContain(label);
    }
    expect(surface).not.toContain("عنوان مشتری دیگر");
    const callbacks = collectButtons(listMessages)
      .map(callbackData)
      .filter((value): value is string => typeof value === "string");
    for (const order of ownOrders) {
      expect(callbacks.some((value) => value.includes(order.id))).toBe(true);
    }
    expect(callbacks.some((value) => value.includes(otherOrder.id))).toBe(false);
  });

  for (const state of ALL_STATES) {
    it(`shows the exact Persian label ${STATE_LABELS[state]} for a ${state} Order and no other state label`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      world.ordersRepository.seed(
        makeOrder({
          id: `order-${state}`,
          customerPhone: CUSTOMER_PHONE,
          state,
          title: `عنوان ${state}`,
          cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
        }),
      );
      world.ordersRepository.seed(
        makeOrder({
          id: "other-customer-order",
          customerPhone: OTHER_CUSTOMER_PHONE,
          state: "delivered",
          title: "عنوان مشتری دیگر",
        }),
      );
      const runtime = createRuntime(world);
      const mark = world.gateway.messages.length;

      await sendText(world, runtime, "سفارش‌های من");

      const surface = combinedTextSince(world, mark);
      expect(surface).toContain(STATE_LABELS[state]);
      for (const [otherState, otherLabel] of Object.entries(STATE_LABELS)) {
        if (otherState === state) continue;
        expect(surface).not.toContain(otherLabel);
      }
      expect(surface).not.toContain("عنوان مشتری دیگر");
    });
  }

  it("shows no Order data to an unverified chat", async () => {
    const world = createWorld();
    world.ordersRepository.seed(
      makeOrder({
        id: "private-order",
        customerPhone: CUSTOMER_PHONE,
        state: "delivered",
        title: "عنوان خصوصی",
      }),
    );
    const runtime = createRuntime(world);
    const mark = world.gateway.messages.length;

    let error: unknown = null;
    try {
      await sendText(world, runtime, "سفارش‌های من");
    } catch (caught) {
      error = caught;
    }

    if (error) {
      expect(error).toMatchObject({ code: "CUSTOMER_UNVERIFIED" });
    }
    const surface = combinedSurface(messagesSince(world, mark));
    expect(surface).not.toContain("عنوان خصوصی");
    expect(surface).not.toContain("order-private");
  });
});

describe("spec-02-ticket-04 Order detail", () => {
  it("shows a Draft Order's details, Persian state, and its resume and cancel actions", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const draft = makeOrder({
      id: "draft-detail-1",
      customerPhone: CUSTOMER_PHONE,
      state: "draft",
      university: "دانشگاه علوم پزشکی تهران",
      degree: "professional_doctorate",
      major: "medicine",
      title: "بررسی نقش هوش مصنوعی در آموزش پزشکی",
      rush: true,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
      acceptedAt: null,
      deadlineAt: null,
      readyAt: null,
    });
    world.ordersRepository.seed(draft);
    const runtime = createRuntime(world);
    const listMark = world.gateway.messages.length;

    await sendText(world, runtime, "سفارش‌های من");
    const detailData = findButtonDataContaining(
      messagesSince(world, listMark),
      draft.id,
    );
    const detailMark = world.gateway.messages.length;
    await sendCallback(world, runtime, detailData);

    const detailMessages = messagesSince(world, detailMark);
    const surface = combinedSurface(detailMessages);
    expect(surface).toContain("پیش‌نویس");
    expect(surface).toContain("دانشگاه علوم پزشکی تهران");
    expect(surface).toContain("بررسی نقش هوش مصنوعی در آموزش پزشکی");
    expect(surface).toContain("دکتری حرفه‌ای");
    expect(surface).toContain("پزشکی");
    expect(surface).toContain("۹۵۰");
    expect(surface).toContain("۴۷۵");
    expect(hasButtonLabel(detailMessages, "ادامهٔ سفارش")).toBe(true);
    expect(hasButtonLabel(detailMessages, "لغو پیش‌نویس")).toBe(true);
  });

  for (const state of ALL_STATES.filter((candidate) => candidate !== "draft")) {
    it(`shows a ${state} Order's details and state without Draft-only actions`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const order = makeOrder({
        id: `detail-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state,
        title: `عنوان جزئیات ${state}`,
        cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
      });
      world.ordersRepository.seed(order);
      const runtime = createRuntime(world);
      const listMark = world.gateway.messages.length;

      await sendText(world, runtime, "سفارش‌های من");
      const detailData = findButtonDataContaining(
        messagesSince(world, listMark),
        order.id,
      );
      const detailMark = world.gateway.messages.length;
      await sendCallback(world, runtime, detailData);

      const detailMessages = messagesSince(world, detailMark);
      const surface = combinedSurface(detailMessages);
      expect(surface).toContain(STATE_LABELS[state]);
      expect(surface).toContain(order.title);
      expect(hasButtonLabel(detailMessages, "ادامهٔ سفارش")).toBe(false);
      expect(hasButtonLabel(detailMessages, "لغو پیش‌نویس")).toBe(false);
    });
  }

  it("rejects selecting another Customer's Order with a Persian explanation and no side effect", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const ownOrder = makeOrder({
      id: "own-order-1",
      customerPhone: CUSTOMER_PHONE,
      state: "delivered",
      title: "عنوان خودم",
    });
    const foreignOrder = makeOrder({
      id: "foreign-order-1",
      customerPhone: OTHER_CUSTOMER_PHONE,
      state: "delivered",
      title: "عنوان محرمانهٔ دیگری",
    });
    world.ordersRepository.seed(ownOrder);
    world.ordersRepository.seed(foreignOrder);
    const runtime = createRuntime(world);
    const listMark = world.gateway.messages.length;
    await sendText(world, runtime, "سفارش‌های من");
    const ownCallback = findButtonDataContaining(
      messagesSince(world, listMark),
      ownOrder.id,
    );
    const foreignCallback = ownCallback.replace(ownOrder.id, foreignOrder.id);
    const before = world.ordersRepository.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, runtime, foreignCallback);

    const surface = combinedTextSince(world, mark);
    expect(surface).toMatch(/[\u0600-\u06FF]/);
    expect(surface).not.toContain(foreignOrder.title);
    expect(world.ordersRepository.snapshot()).toEqual(before);
  });
});
