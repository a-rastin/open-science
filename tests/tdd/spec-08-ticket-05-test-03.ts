import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  OFFER_ID_PATTERN,
  beginPendingOffer,
  bindChat,
  bindCustomerToOrder,
  buttonData,
  createTicket05World,
  invoiceEnsureJobs,
  invoicesFor,
  latestOfferPrompt,
  makeTicket05Draft,
  sendCallback,
  uuid,
} from "./spec-08-ticket-05-harness";

describe("spec-08-ticket-05 resuming and guarding choice buttons", () => {
  it("resumes an unquoted Draft at the missing Rush step with a fresh offer instead of a legacy prompt", async () => {
    const order = makeTicket05Draft({
      id: uuid(5301),
      customerPhone: "+989120005301",
      title: "عنوان موجود",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: null,
      draftOrderId: order.id,
    } as any);

    await sendCallback(world, "order:resume:" + order.id);

    const conversation = await world.conversations.get(CUSTOMER_CHAT);
    expect(conversation).toMatchObject({
      step: "rush",
      draftOrderId: order.id,
      offerVersion: 1,
    });
    expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    const prompt = latestOfferPrompt(world);
    expect(prompt.text ?? "").toContain("۸۰۰");
    expect(prompt.text ?? "").toContain("۹۵۰");
    expect(buttonData(prompt, "عادی")).toBe(
      `rush:${conversation?.offerId}:no`,
    );
    expect(await world.orders.get(order.id)).toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
    });
  });

  it.each(["rush:no", "rush:yes"])(
    "rejects legacy %s choice without mutating the unquoted Draft",
    async (legacyData) => {
      const order = makeTicket05Draft({
        id: uuid(5302 + (legacyData.endsWith("yes") ? 1 : 0)),
        customerPhone: "+989120005302",
        title: "عنوان موجود",
      });
      const world = createTicket05World({ orders: [order] });
      bindCustomerToOrder(world, order);
      await world.conversations.save({
        chatId: CUSTOMER_CHAT,
        step: "rush",
        draftOrderId: order.id,
        offerId: null,
        offerVersion: null,
      } as any);

      try {
        await sendCallback(world, legacyData);
      } catch {
        // A rejected webhook is acceptable only if it leaves no durable change.
      }

      expect(await world.orders.get(order.id)).toEqual(order);
      expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
      expect(invoicesFor(world, order.id)).toHaveLength(0);
    },
  );

  it("rejects a foreign or superseded offer id without mutating the Draft", async () => {
    const order = makeTicket05Draft({
      id: uuid(5304),
      customerPhone: "+989120005304",
      title: "عنوان موجود",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);
    const currentOfferId = uuid(8004);
    const foreignOfferId = uuid(8005);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: order.id,
      offerId: currentOfferId,
      offerVersion: 1,
    } as any);

    try {
      await sendCallback(world, `rush:${foreignOfferId}:no`);
    } catch {
      // State assertions below decide whether the guard held.
    }

    expect(await world.orders.get(order.id)).toEqual(order);
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
    expect(invoicesFor(world, order.id)).toHaveLength(0);
  });

  it("rejects a choice from another verified chat that does not own the Draft", async () => {
    const order = makeTicket05Draft({
      id: uuid(5305),
      customerPhone: "+989120005305",
      title: "عنوان موجود",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order, CUSTOMER_CHAT, "user-owner");
    const foreignChat = "customer-chat-foreign";
    const foreignUser = "customer-user-foreign";
    bindChat(world, foreignChat, foreignUser, "+989120009999");
    const offerId = uuid(8006);
    await world.conversations.save({
      chatId: foreignChat,
      step: "rush",
      draftOrderId: order.id,
      offerId,
      offerVersion: 1,
    } as any);

    try {
      await sendCallback(world, `rush:${offerId}:no`, foreignChat, foreignUser);
    } catch {
      // State assertions below decide whether the guard held.
    }

    expect(await world.orders.get(order.id)).toEqual(order);
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
    expect(invoicesFor(world, order.id)).toHaveLength(0);
  });

  it("cannot bind a superseded offer after a replacement was committed", async () => {
    const order = makeTicket05Draft({
      id: uuid(5307),
      customerPhone: "+989120005307",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);
    const { conversation } = await beginPendingOffer(world, order);
    expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    const oldOfferId = conversation!.offerId;

    await world.publishPrices({ professionalBase: 900 });
    await sendCallback(world, `rush:${oldOfferId}:no`);

    const superseded = await world.conversations.get(CUSTOMER_CHAT);
    expect(superseded?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    expect(superseded?.offerId).not.toBe(oldOfferId);
    expect(await world.orders.get(order.id)).toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
    });
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);

    try {
      await sendCallback(world, `rush:${oldOfferId}:yes`);
    } catch {
      // The old button is inert; durable checks follow.
    }

    expect(await world.orders.get(order.id)).toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
    });
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
    expect(invoicesFor(world, order.id)).toHaveLength(0);
  });
});
