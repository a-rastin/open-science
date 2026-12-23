import { describe, expect, it } from "vitest";
import {
  ALL_STATES,
  CHAT,
  CUSTOMER_PHONE,
  LATER_NOW,
  STATE_LABELS,
  USER_ID,
  combinedTextSince,
  createRuntime,
  createWorld,
  findButtonDataContaining,
  findDetailAndAction,
  hasButtonLabel,
  makeOrder,
  messagesSince,
  sendCallback,
  sendText,
} from "./spec-02-ticket-04-harness";

const EDITABLE_STATES = ["draft", "awaiting_acceptance"] as const;
const LOCKED_STATES = ALL_STATES.filter(
  (state) => state !== "draft" && state !== "awaiting_acceptance",
);

async function openDetail(
  world: ReturnType<typeof createWorld>,
  runtime: ReturnType<typeof createRuntime>,
  orderId: string,
) {
  const listMark = world.gateway.messages.length;
  await sendText(world, runtime, "سفارش‌های من");
  const detailData = findButtonDataContaining(messagesSince(world, listMark), orderId);
  const detailMark = world.gateway.messages.length;
  await sendCallback(world, runtime, detailData);
  return messagesSince(world, detailMark);
}

describe("spec-02-ticket-05 Bot Title editing", () => {
  for (const state of EDITABLE_STATES) {
    it(`offers ویرایش عنوان in ${state} and saves the new Title text through Orders.updateTitle`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const order = makeOrder({
        id: `edit-title-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state,
        title: "عنوان پیشین",
      });
      world.ordersRepository.seed(order);
      const runtime = createRuntime(world);
      const editData = await findDetailAndAction(
        world,
        runtime,
        order.id,
        "ویرایش عنوان",
      );
      const otherFields = {
        state: order.state,
        university: order.university,
        degree: order.degree,
        major: order.major,
        rush: order.rush,
        totalStars: order.totalStars,
        depositStars: order.depositStars,
        finalPaymentStars: order.finalPaymentStars,
      };

      const promptMark = world.gateway.messages.length;
      await sendCallback(world, runtime, editData);
      expect(combinedTextSince(world, promptMark)).toMatch(/[\u0600-\u06FF]/);

      world.setNow(LATER_NOW);
      const replyMark = world.gateway.messages.length;
      const newTitle = "عنوان تازه پس از ویرایش";
      await sendText(world, runtime, newTitle);

      expect(combinedTextSince(world, replyMark)).toMatch(/[\u0600-\u06FF]/);
      expect(await runtime.orders.get(order.id)).toMatchObject({
        ...otherFields,
        id: order.id,
        title: newTitle,
        updatedAt: LATER_NOW,
      });
    });
  }

  for (const [label, badTitle] of [
    ["empty", "   "],
    ["overlong", "ع".repeat(501)],
  ] as const) {
    it(`rejects an ${label} Title during editing with a Persian explanation and no Order change`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const order = makeOrder({
        id: `edit-title-invalid-${label}`,
        customerPhone: CUSTOMER_PHONE,
        state: "draft",
        title: "عنوان دست‌نخورده",
      });
      world.ordersRepository.seed(order);
      const runtime = createRuntime(world);
      const editData = await findDetailAndAction(
        world,
        runtime,
        order.id,
        "ویرایش عنوان",
      );
      await sendCallback(world, runtime, editData);
      const ordersBefore = world.ordersRepository.snapshot();
      const mark = world.gateway.messages.length;

      await sendText(world, runtime, badTitle);

      expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
      expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
      expect((await runtime.orders.get(order.id))?.title).toBe(order.title);
    });
  }

  for (const state of LOCKED_STATES) {
    it(`does not offer ویرایش عنوان in ${state}`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const order = makeOrder({
        id: `no-edit-title-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state,
        title: "عنوان قفل‌شده",
        cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
      });
      world.ordersRepository.seed(order);
      const runtime = createRuntime(world);

      const detailMessages = await openDetail(world, runtime, order.id);

      expect(detailMessages.length).toBeGreaterThan(0);
      expect(
        detailMessages.map((message) => message.text ?? "").join("\n"),
      ).toContain(STATE_LABELS[state]);
      expect(hasButtonLabel(detailMessages, "ویرایش عنوان")).toBe(false);
    });
  }
});
