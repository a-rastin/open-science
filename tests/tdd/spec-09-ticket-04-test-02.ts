import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  NOW,
  PRICING_UNAVAILABLE_TEXT,
  SHOP_PAUSED_NOTICE,
  bindCustomer,
  combinedText,
  declarationAcceptButton,
  loginSpec09Ticket04World,
  makeDraft,
  messagesSince,
  openShop,
  sendCallback,
  suspendAllDegrees,
  uuid,
} from "./spec-09-ticket-04-harness";

describe("spec-09-ticket-04 declaration acceptance guards after the shop opens", () => {
  it("rejects تایید after a full pause with the shop notice and records no acceptance, Draft, or reservation", async () => {
    const { world, login, cookie } = await loginSpec09Ticket04World();
    bindCustomer(world);
    const shopMessages = await openShop(world);
    const acceptData = declarationAcceptButton(shopMessages);
    expect(acceptData).toBeTruthy();

    await suspendAllDegrees(world, login.rawSessionToken, cookie);
    const beforeOrders = world.ordersRepository.snapshot();
    const beforeConversations = world.conversations.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, acceptData!);

    const reply = combinedText(messagesSince(world, mark));
    expect(reply).toContain(SHOP_PAUSED_NOTICE);
    expect(world.ordersRepository.snapshot()).toEqual(beforeOrders);
    expect(world.conversations.snapshot()).toEqual(beforeConversations);
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toEqual([]);
  });

  it("returns PRICING_UNAVAILABLE and creates no Draft when the pricing pointer is missing at تایید", async () => {
    const { world } = await loginSpec09Ticket04World();
    bindCustomer(world);
    const shopMessages = await openShop(world);
    const acceptData = declarationAcceptButton(shopMessages);
    expect(acceptData).toBeTruthy();

    world.pricingRepository.setCurrent(null);
    const beforeOrders = world.ordersRepository.snapshot();
    const beforeConversations = world.conversations.snapshot();
    const mark = world.gateway.messages.length;

    let thrown: unknown = null;
    try {
      await sendCallback(world, acceptData!);
    } catch (error) {
      thrown = error;
    }

    const reply = combinedText(messagesSince(world, mark));
    if (thrown) {
      expect(thrown).toMatchObject({ code: "PRICING_UNAVAILABLE" });
    } else {
      expect(reply).toContain(PRICING_UNAVAILABLE_TEXT);
    }
    expect(reply).not.toContain(SHOP_PAUSED_NOTICE);
    expect(world.ordersRepository.snapshot()).toEqual(beforeOrders);
    expect(world.conversations.snapshot()).toEqual(beforeConversations);
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toEqual([]);
  });

  it("rechecks verified phone ownership at تایید", async () => {
    const { world } = await loginSpec09Ticket04World();
    bindCustomer(world);
    const shopMessages = await openShop(world);
    const acceptData = declarationAcceptButton(shopMessages);
    expect(acceptData).toBeTruthy();
    world.customers.unbindChat(CUSTOMER_CHAT);
    const beforeOrders = world.ordersRepository.snapshot();
    const mark = world.gateway.messages.length;

    let thrown: unknown = null;
    try {
      await sendCallback(world, acceptData!);
    } catch (error) {
      thrown = error;
    }

    const reply = combinedText(messagesSince(world, mark));
    if (thrown) {
      expect(thrown).toMatchObject({ code: "CUSTOMER_UNVERIFIED" });
    } else {
      expect(reply).toMatch(/[\u0600-\u06FF]/);
    }
    expect(world.ordersRepository.snapshot()).toEqual(beforeOrders);
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
  });

  it("rechecks the free Active Order slot at تایید", async () => {
    const { world } = await loginSpec09Ticket04World();
    bindCustomer(world);
    const shopMessages = await openShop(world);
    const acceptData = declarationAcceptButton(shopMessages);
    expect(acceptData).toBeTruthy();
    const existing = makeDraft({
      id: uuid(4201),
      customerPhone: CUSTOMER_PHONE,
      state: "awaiting_acceptance",
      university: "دانشگاه تهران",
      degree: "professional_doctorate",
      major: "medicine",
      title: "عنوان موجود",
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    world.ordersRepository.seed(existing);
    const beforeOrders = world.ordersRepository.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, acceptData!);

    const reply = combinedText(messagesSince(world, mark));
    expect(reply).toMatch(/سفارش فعال/);
    expect(world.ordersRepository.snapshot()).toEqual(beforeOrders);
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(1);
  });
});
