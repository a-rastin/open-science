import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  NOW,
  SHOP_PAUSED_NOTICE,
  UNIVERSITY_PROMPT,
  acceptDeclaration,
  bindCustomer,
  combinedText,
  declarationAcceptButton,
  loginSpec09Ticket04World,
  messagesSince,
  openShop,
  sendCallback,
  suspendAllDegrees,
} from "./spec-09-ticket-04-harness";

describe("spec-09-ticket-04 atomic declaration acceptance and locking", () => {
  it("prompts for University with the new text and creates one Draft even on duplicate تایید", async () => {
    const { world } = await loginSpec09Ticket04World();
    bindCustomer(world);
    const { acceptedMessages, data } = await acceptDeclaration(world);

    expect(combinedText(acceptedMessages)).toContain(UNIVERSITY_PROMPT);
    const firstDraft = await world.orders.findActiveForCustomer(CUSTOMER_PHONE);
    expect(firstDraft).toMatchObject({
      customerPhone: CUSTOMER_PHONE,
      state: "draft",
      university: null,
      degree: null,
      major: null,
      title: null,
      declarationAcceptedAt: NOW,
    });
    const conversation = await world.conversations.get(CUSTOMER_CHAT);
    expect(conversation).toMatchObject({
      step: "university",
      draftOrderId: firstDraft!.id,
    });

    await sendCallback(world, data);

    const orders = await world.orders.listForCustomer(CUSTOMER_PHONE);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      id: firstDraft!.id,
      state: "draft",
      declarationAcceptedAt: NOW,
    });
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toMatchObject({
      id: firstDraft!.id,
    });
    expect((await world.conversations.get(CUSTOMER_CHAT))?.draftOrderId).toBe(
      firstDraft!.id,
    );
  });

  it("serializes تایید on the acting conversation so a pause committed while waiting wins", async () => {
    const { world, login, cookie } = await loginSpec09Ticket04World({
      concurrentTransactions: true,
    });
    bindCustomer(world);
    const shopMessages = await openShop(world);
    const acceptData = declarationAcceptButton(shopMessages);
    expect(acceptData).toBeTruthy();
    const beforeOrders = world.ordersRepository.snapshot();
    world.conversations.onLock = async (chatId) => {
      if (chatId !== CUSTOMER_CHAT) return;
      await suspendAllDegrees(world, login.rawSessionToken, cookie);
    };
    const mark = world.gateway.messages.length;

    await sendCallback(world, acceptData!);

    const reply = combinedText(messagesSince(world, mark));
    expect(reply).toContain(SHOP_PAUSED_NOTICE);
    expect(world.ordersRepository.snapshot()).toEqual(beforeOrders);
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toEqual([]);
  });
});
