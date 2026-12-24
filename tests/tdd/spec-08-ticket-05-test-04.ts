import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  bindChat,
  bindCustomerToOrder,
  combinedText,
  createTicket05World,
  invoiceEnsureJobs,
  invoicesFor,
  makeTicket05Draft,
  messagesSince,
  runDueJobs,
  sendCallback,
  sendMessage,
  uuid,
} from "./spec-08-ticket-05-harness";

describe("spec-08-ticket-05 missing pricing and racing chats", () => {
  it("returns PRICING_UNAVAILABLE on the Rush preview without falling back to initial totals", async () => {
    const order = makeTicket05Draft({
      id: uuid(5401),
      customerPhone: "+989120005401",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "title",
      draftOrderId: order.id,
    } as any);
    world.removePricingPointer();

    const mark = world.gateway.messages.length;
    let thrown: unknown = null;
    try {
      await sendMessage(world, "عنوان پیشنهادی");
    } catch (error) {
      thrown = error;
    }
    const reply = combinedText(messagesSince(world, mark));
    expect(reply).toContain("قیمت‌ها در دسترس نیستند.");
    expect(reply).not.toContain("۸۰۰");
    expect(reply).not.toContain("۹۵۰");

    const conversation = await world.conversations.get(CUSTOMER_CHAT);
    expect(conversation?.offerId ?? null).toBeNull();
    expect(await world.orders.get(order.id)).toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
    expect(invoicesFor(world, order.id)).toHaveLength(0);
    void thrown;
  });

  it("returns PRICING_UNAVAILABLE when binding a valid pending offer after the pointer disappears", async () => {
    const order = makeTicket05Draft({
      id: uuid(5402),
      customerPhone: "+989120005402",
      title: "عنوان موجود",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);
    const offerId = uuid(9402);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: order.id,
      offerId,
      offerVersion: 1,
    } as any);
    world.removePricingPointer();

    const mark = world.gateway.messages.length;
    let thrown: unknown = null;
    try {
      await sendCallback(world, `rush:${offerId}:no`);
    } catch (error) {
      thrown = error;
    }
    const reply = combinedText(messagesSince(world, mark));
    expect(reply).toContain("قیمت‌ها در دسترس نیستند.");

    expect(await world.orders.get(order.id)).toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
    expect(invoicesFor(world, order.id)).toHaveLength(0);
    void thrown;
  });

  it("lets only one of two verified chats racing on one Draft bind it and creates one Deposit obligation", async () => {
    const phone = "+989120005403";
    const order = makeTicket05Draft({
      id: uuid(5403),
      customerPhone: phone,
      title: "عنوان موجود",
    });
    const world = createTicket05World({
      orders: [order],
      concurrentTransactions: true,
    });
    const chatA = "customer-chat-race-a";
    const userA = "customer-user-race-a";
    const chatB = "customer-chat-race-b";
    const userB = "customer-user-race-b";
    bindChat(world, chatA, userA, phone);
    bindChat(world, chatB, userB, phone);
    const offerA = uuid(9403);
    const offerB = uuid(9404);
    await world.conversations.save({
      chatId: chatA,
      step: "rush",
      draftOrderId: order.id,
      offerId: offerA,
      offerVersion: 1,
    } as any);
    await world.conversations.save({
      chatId: chatB,
      step: "rush",
      draftOrderId: order.id,
      offerId: offerB,
      offerVersion: 1,
    } as any);

    const results = await Promise.allSettled([
      sendCallback(world, `rush:${offerA}:yes`, chatA, userA),
      sendCallback(world, `rush:${offerB}:yes`, chatB, userB),
    ]);
    expect(results).toHaveLength(2);

    expect(await world.orders.get(order.id)).toMatchObject({
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    expect(world.ordersRepository.updatesFor(order.id)).toHaveLength(1);
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(1);

    await runDueJobs(world);
    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ amountStars: 475, purpose: "deposit" });
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(1);
  });
});
