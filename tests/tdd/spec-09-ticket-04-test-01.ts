import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  NOW,
  SHOP_PAUSED_NOTICE,
  bindCustomer,
  buttonLabels,
  collectButtons,
  combinedText,
  createSpec09Ticket04World,
  hasDeclarationAcceptance,
  hasButtonLabel,
  loginSpec09Ticket04World,
  makeDraft,
  messagesSince,
  openShop,
  restartOperations,
  sendCallback,
  sendText,
  suspendAllDegrees,
  uuid,
} from "./spec-09-ticket-04-harness";

function callbackData(button: any): string {
  return button.callback_data ?? button.callbackData ?? button.data;
}

describe("spec-09-ticket-04 shop Draft resumption and full pause", () => {
  it("offers the verified Customer's existing Draft at فروشگاه after restart instead of the declaration", async () => {
    const { world } = await loginSpec09Ticket04World();
    bindCustomer(world);
    const draft = makeDraft({
      id: uuid(4101),
      customerPhone: CUSTOMER_PHONE,
      university: "دانشگاه علوم پزشکی تهران",
      createdAt: NOW,
      updatedAt: NOW,
    });
    world.ordersRepository.seed(draft);
    restartOperations(world);

    const shopMessages = await openShop(world);

    expect(hasDeclarationAcceptance(shopMessages)).toBe(false);
    expect(combinedText(shopMessages)).not.toContain(
      "متن را خوانده و مفاد آن را می‌پذیریم",
    );
    const resumeButton = collectButtons(shopMessages).find(
      (button) => button.text === "ادامهٔ سفارش",
    );
    const alreadyResumed = combinedText(shopMessages).includes(
      "مقطع تحصیلی",
    );
    expect(
      Boolean(resumeButton) || alreadyResumed,
      `expected فروشگاه to offer Draft resumption; got ${JSON.stringify(
        shopMessages,
      )}`,
    ).toBe(true);

    let resumeMessages = shopMessages;
    if (resumeButton) {
      const mark = world.gateway.messages.length;
      await sendCallback(world, callbackData(resumeButton));
      resumeMessages = messagesSince(world, mark);
    }
    const surface = combinedText(resumeMessages);
    expect(surface).not.toContain("نام دانشگاه محل تحصیل خود را وارد کنید");
    expect(surface).not.toContain("نام دانشگاه محل تحصیل خود را بنویسید.");
    expect(surface).toContain("مقطع تحصیلی");
    expect(hasDeclarationAcceptance(resumeMessages)).toBe(false);

    expect(await world.orders.get(draft.id)).toEqual(draft);
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(1);
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toMatchObject({
      id: draft.id,
      state: "draft",
      university: "دانشگاه علوم پزشکی تهران",
    });
  });

  it("shows the full pause notice at فروشگاه instead of starting intake when all five Degrees are paused", async () => {
    const { world, login, cookie } = await loginSpec09Ticket04World();
    bindCustomer(world);
    await suspendAllDegrees(world, login.rawSessionToken, cookie);
    const beforeOrders = world.ordersRepository.snapshot();
    const beforeConversations = world.conversations.snapshot();
    const mark = world.gateway.messages.length;

    await sendText(world, "فروشگاه");

    const shopMessages = messagesSince(world, mark);
    const surface = combinedText(shopMessages);
    expect(surface).toContain(SHOP_PAUSED_NOTICE);
    expect(hasDeclarationAcceptance(shopMessages)).toBe(false);
    expect(hasButtonLabel(shopMessages, "متن را خوانده و مفاد آن را می‌پذیریم")).toBe(
      false,
    );
    expect(buttonLabels(shopMessages).some((label) => label.includes("تایید"))).toBe(
      false,
    );
    expect(world.ordersRepository.snapshot()).toEqual(beforeOrders);
    expect(world.conversations.snapshot()).toEqual(beforeConversations);
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toEqual([]);
  });
});
