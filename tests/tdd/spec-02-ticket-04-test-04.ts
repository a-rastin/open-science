import { describe, expect, it } from "vitest";
import {
  CHAT,
  CUSTOMER_PHONE,
  FIXED_NOW,
  LATER_NOW,
  OTHER_CUSTOMER_PHONE,
  USER_ID,
  combinedTextSince,
  createRuntime,
  createWorld,
  findDetailAndAction,
  makeOrder,
  sendCallback,
  sendText,
} from "./spec-02-ticket-04-harness";

function startIntake(world: ReturnType<typeof createWorld>) {
  const runtime = createRuntime(world);
  return {
    runtime,
    async begin() {
      await sendText(world, runtime, "فروشگاه");
      await sendCallback(world, runtime, "decl:accept");
      await sendText(world, runtime, "دانشگاه علوم پزشکی تهران");
      return (await runtime.orders.listForCustomer(CUSTOMER_PHONE))[0];
    },
  };
}

describe("spec-02-ticket-04 Draft cancellation", () => {
  it("cancels a Draft, clears the conversation draft reference, and frees the Active Order slot for a new purchase", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const intake = startIntake(world);
    const draft = await intake.begin();
    const cancelData = await findDetailAndAction(
      world,
      intake.runtime,
      draft.id,
      "لغو پیش‌نویس",
    );
    const mark = world.gateway.messages.length;

    await sendCallback(world, intake.runtime, cancelData);

    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect(await intake.runtime.orders.get(draft.id)).toMatchObject({
      id: draft.id,
      state: "cancelled",
      cancelledAt: FIXED_NOW,
      university: "دانشگاه علوم پزشکی تهران",
    });
    expect(await intake.runtime.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
    const conversation = await world.conversations.get(CHAT);
    expect(conversation?.draftOrderId ?? null).toBeNull();

    await sendText(world, intake.runtime, "فروشگاه");
    await sendCallback(world, intake.runtime, "decl:accept");

    const orders = await intake.runtime.orders.listForCustomer(CUSTOMER_PHONE);
    expect(orders).toHaveLength(2);
    expect(orders.find((order) => order.id === draft.id)?.state).toBe("cancelled");
    const active = await intake.runtime.orders.findActiveForCustomer(CUSTOMER_PHONE);
    expect(active).toMatchObject({ state: "draft", customerPhone: CUSTOMER_PHONE });
    expect(active?.id).not.toBe(draft.id);
    const newConversation = await world.conversations.get(CHAT);
    expect(newConversation?.draftOrderId).toBe(active?.id);
  });

  it("rejects a stale cancel callback after the Order left Draft with a Persian explanation and no state change", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const draft = await runtime.orders.createDraft(CUSTOMER_PHONE);
    await runtime.orders.updateDraft(draft.id, {
      university: "دانشگاه تهران",
      degree: "professional_doctorate",
      major: "medicine",
      title: "عنوان کامل پیش‌نویس",
      rush: false,
    });
    await world.conversations.save({
      chatId: CHAT,
      step: "quote",
      draftOrderId: draft.id,
    });
    const cancelData = await findDetailAndAction(
      world,
      runtime,
      draft.id,
      "لغو پیش‌نویس",
    );
    await runtime.orders.recordDepositSettled(draft.id);
    world.setNow(LATER_NOW);
    const ordersBefore = world.ordersRepository.snapshot();
    const conversationsBefore = world.conversations.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, runtime, cancelData);

    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.conversations.snapshot()).toEqual(conversationsBefore);
    expect(await runtime.orders.get(draft.id)).toMatchObject({
      state: "awaiting_acceptance",
      cancelledAt: null,
    });
  });

  it("rejects a repeated cancel callback after cancellation with a Persian explanation and no state change", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const intake = startIntake(world);
    const draft = await intake.begin();
    const cancelData = await findDetailAndAction(
      world,
      intake.runtime,
      draft.id,
      "لغو پیش‌نویس",
    );
    await sendCallback(world, intake.runtime, cancelData);
    const cancelled = await intake.runtime.orders.get(draft.id);
    world.setNow(LATER_NOW);
    const ordersBefore = world.ordersRepository.snapshot();
    const conversationsBefore = world.conversations.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, intake.runtime, cancelData);

    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.conversations.snapshot()).toEqual(conversationsBefore);
    expect(await intake.runtime.orders.get(draft.id)).toEqual(cancelled);
  });

  it("rejects a cancel callback targeting another Customer's Draft with no state change", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const ownDraft = await runtime.orders.createDraft(CUSTOMER_PHONE);
    const foreignDraft = makeOrder({
      id: "foreign-draft",
      customerPhone: OTHER_CUSTOMER_PHONE,
      state: "draft",
      university: "دانشگاه دیگری",
      title: null,
      acceptedAt: null,
      deadlineAt: null,
      readyAt: null,
    });
    world.ordersRepository.seed(foreignDraft);
    const cancelData = await findDetailAndAction(
      world,
      runtime,
      ownDraft.id,
      "لغو پیش‌نویس",
    );
    const foreignCancelData = cancelData.replace(ownDraft.id, foreignDraft.id);
    const before = world.ordersRepository.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, runtime, foreignCancelData);

    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect(world.ordersRepository.snapshot()).toEqual(before);
    expect(await runtime.orders.get(foreignDraft.id)).toMatchObject({ state: "draft" });
  });
});
