import { describe, expect, it } from "vitest";
import {
  ALL_STATES,
  CHAT,
  CUSTOMER_PHONE,
  LATER_NOW,
  OTHER_CUSTOMER_PHONE,
  USER_ID,
  combinedTextSince,
  createRuntime,
  createWorld,
  findDetailAndAction,
  makeOrder,
  messagesSince,
  sendCallback,
} from "./spec-02-ticket-04-harness";

const LOCKED_STATES = ALL_STATES.filter(
  (state) => state !== "draft" && state !== "awaiting_acceptance",
);
const NON_DRAFT_STATES = ALL_STATES.filter((state) => state !== "draft");

function collectUrlButtons(messages: any[]) {
  const buttons: any[] = [];
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value.text === "string" && typeof value.url === "string") {
      buttons.push(value);
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(messages.map((message) => message.replyMarkup));
  return buttons;
}

describe("spec-02-ticket-05 stale callbacks", () => {
  for (const state of LOCKED_STATES) {
    it(`rejects a stale ویرایش عنوان callback in ${state} with a Persian explanation and no side effects`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const editable = makeOrder({
        id: `stale-edit-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state: "awaiting_acceptance",
        title: "عنوان قابل ویرایش",
      });
      world.ordersRepository.seed(editable);
      const runtime = createRuntime(world);
      const editData = await findDetailAndAction(
        world,
        runtime,
        editable.id,
        "ویرایش عنوان",
      );
      world.ordersRepository.seed(
        makeOrder({
          ...editable,
          state,
          cancelledAt: state === "cancelled" ? LATER_NOW : null,
        }),
      );
      const ordersBefore = world.ordersRepository.snapshot();
      const paymentsBefore = world.paymentsRepository.snapshot();
      const conversationsBefore = world.conversations.snapshot();
      const schedulerBefore = world.scheduler.snapshot();
      const mark = world.gateway.messages.length;

      await sendCallback(world, runtime, editData);

      expect(messagesSince(world, mark).length).toBeGreaterThan(0);
      expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
      expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
      expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
      expect(world.conversations.snapshot()).toEqual(conversationsBefore);
      expect(world.scheduler.snapshot()).toEqual(schedulerBefore);
    });
  }

  for (const state of NON_DRAFT_STATES) {
    it(`rejects a stale پرداخت پیش‌پرداخت callback in ${state} with a Persian explanation and no side effects`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const draft = makeOrder({
        id: `stale-deposit-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state: "draft",
      });
      world.ordersRepository.seed(draft);
      const runtime = createRuntime(world);
      const paymentData = await findDetailAndAction(
        world,
        runtime,
        draft.id,
        "پرداخت پیش‌پرداخت",
      );
      world.ordersRepository.seed(
        makeOrder({
          ...draft,
          state,
          cancelledAt: state === "cancelled" ? LATER_NOW : null,
        }),
      );
      const ordersBefore = world.ordersRepository.snapshot();
      const paymentsBefore = world.paymentsRepository.snapshot();
      const conversationsBefore = world.conversations.snapshot();
      const schedulerBefore = world.scheduler.snapshot();
      const mark = world.gateway.messages.length;

      await sendCallback(world, runtime, paymentData);

      expect(messagesSince(world, mark).length).toBeGreaterThan(0);
      expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
      expect(collectUrlButtons(messagesSince(world, mark))).toHaveLength(0);
      expect(world.gateway.invoiceLinks).toHaveLength(0);
      expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
      expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
      expect(world.conversations.snapshot()).toEqual(conversationsBefore);
      expect(world.scheduler.snapshot()).toEqual(schedulerBefore);
    });
  }

  it("rejects another Customer's edit callback with a Persian explanation and no side effects", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const ownOrder = makeOrder({
      id: "own-editable-order",
      customerPhone: CUSTOMER_PHONE,
      state: "awaiting_acceptance",
      title: "عنوان خودم",
    });
    const foreignOrder = makeOrder({
      id: "foreign-editable-order",
      customerPhone: OTHER_CUSTOMER_PHONE,
      state: "awaiting_acceptance",
      title: "عنوان دیگری",
    });
    world.ordersRepository.seed(ownOrder);
    world.ordersRepository.seed(foreignOrder);
    const runtime = createRuntime(world);
    const ownEditData = await findDetailAndAction(
      world,
      runtime,
      ownOrder.id,
      "ویرایش عنوان",
    );
    const foreignEditData = ownEditData.replace(ownOrder.id, foreignOrder.id);
    const ordersBefore = world.ordersRepository.snapshot();
    const conversationsBefore = world.conversations.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, runtime, foreignEditData);

    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.conversations.snapshot()).toEqual(conversationsBefore);
  });
});
