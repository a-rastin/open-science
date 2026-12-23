import { describe, expect, it } from "vitest";
import {
  CHAT,
  CUSTOMER_PHONE,
  NOW,
  USER_ID,
  createWorld,
  sendCallback,
} from "./spec-03-ticket-05-harness";

describe("spec-03-ticket-05 Customer bot Draft cancellation", () => {
  it("continues to cancel a Draft, clear the conversation draft reference, and release the Active Order slot", async () => {
    const world = createWorld({ initialNow: NOW });
    world.customers.bind(CHAT, USER_ID, CUSTOMER_PHONE);
    const draft = await world.orders.createDraft(CUSTOMER_PHONE);
    await world.conversations.save({
      chatId: CHAT,
      step: "quote",
      draftOrderId: draft.id,
    });

    await sendCallback(world, `order:cancel:${draft.id}`);

    expect(world.gateway.messages.at(-1)?.text).toMatch(/[\u0600-\u06FF]/);
    expect(world.gateway.messages.at(-1)?.text).toMatch(/لغو/);
    expect(await world.orders.get(draft.id)).toMatchObject({
      id: draft.id,
      state: "cancelled",
      cancelledAt: NOW,
      updatedAt: NOW,
    });
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
    expect((await world.conversations.get(CHAT))?.draftOrderId ?? null).toBeNull();

    const nextDraft = await world.orders.createDraft(CUSTOMER_PHONE);
    expect(nextDraft.state).toBe("draft");
    expect(nextDraft.id).not.toBe(draft.id);
  });
});
