import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  OFFER_ID_PATTERN,
  beginPendingOffer,
  bindCustomerToOrder,
  buttonData,
  combinedText,
  createTicket05World,
  invoiceEnsureJobs,
  invoicesFor,
  latestOfferPrompt,
  makeTicket05Draft,
  messagesSince,
  runDueJobs,
  sendCallback,
  sendMessage,
  uuid,
} from "./spec-08-ticket-05-harness";

describe("spec-08-ticket-05 price changes during choice", () => {
  it("requires a new choice when only the unselected surcharge changes while choosing standard", async () => {
    const order = makeTicket05Draft({
      id: uuid(5201),
      customerPhone: "+989120005201",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);

    const { conversation } = await beginPendingOffer(world, order);
    expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    const oldOfferId = conversation!.offerId;

    await world.publishPrices({ rushSurcharge: 250 });

    const mark = world.gateway.messages.length;
    await sendCallback(world, `rush:${oldOfferId}:no`);

    const unchanged = await world.orders.get(order.id);
    expect(unchanged).toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
    expect(invoicesFor(world, order.id)).toHaveLength(0);
    const refreshedMessages = messagesSince(world, mark);
    const refreshedText = combinedText(refreshedMessages);
    expect(refreshedText).toContain(
      "قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.",
    );
    expect(refreshedText).toContain("۸۰۰");
    expect(refreshedText).toContain("۱۰۵۰");

    const refreshed = await world.conversations.get(CUSTOMER_CHAT);
    expect(refreshed).toMatchObject({
      step: "rush",
      draftOrderId: order.id,
      offerVersion: 2,
    });
    expect(refreshed?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    expect(refreshed?.offerId).not.toBe(oldOfferId);
    const refreshedPrompt = latestOfferPrompt(world);
    expect(buttonData(refreshedPrompt, "عادی")).toBe(
      `rush:${refreshed?.offerId}:no`,
    );
    expect(buttonData(refreshedPrompt, "عجله دارم")).toBe(
      `rush:${refreshed?.offerId}:yes`,
    );

    await sendCallback(world, buttonData(refreshedPrompt, "عادی"));
    const frozen = await world.orders.get(order.id);
    expect(frozen).toMatchObject({
      rush: false,
      quoteVersion: 2,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    const after = await world.conversations.get(CUSTOMER_CHAT);
    expect(after?.offerId ?? null).toBeNull();
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(1);
    await runDueJobs(world);
    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ amountStars: 400, purpose: "deposit" });
  });

  it.each([
    {
      label: "عادی",
      rush: false,
      total: 900,
      half: 450,
      persianTotal: "۹۰۰",
      persianHalf: "۴۵۰",
      orderId: 5210,
      phone: "+989120005210",
    },
    {
      label: "عجله دارم",
      rush: true,
      total: 1050,
      half: 525,
      persianTotal: "۱۰۵۰",
      persianHalf: "۵۲۵",
      orderId: 5211,
      phone: "+989120005211",
    },
  ])(
    "refreshes a pending offer after a base change and freezes a fresh $label choice",
    async ({ label, rush, total, half, persianTotal, persianHalf, orderId, phone }) => {
      const order = makeTicket05Draft({
        id: uuid(orderId),
        customerPhone: phone,
      });
      const world = createTicket05World({ orders: [order] });
      bindCustomerToOrder(world, order);

      const { conversation } = await beginPendingOffer(world, order);
      expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
      const oldOfferId = conversation!.offerId;

      await world.publishPrices({ professionalBase: 900 });

      const mark = world.gateway.messages.length;
      await sendCallback(world, `rush:${oldOfferId}:no`);

      const untouched = await world.orders.get(order.id);
      expect(untouched).toMatchObject({
        rush: null,
        quoteVersion: null,
        totalStars: null,
      });
      expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
      const refreshedText = combinedText(messagesSince(world, mark));
      expect(refreshedText).toContain(
        "قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.",
      );
      expect(refreshedText).toContain("۹۰۰");
      expect(refreshedText).toContain("۱۰۵۰");

      const refreshed = await world.conversations.get(CUSTOMER_CHAT);
      expect(refreshed).toMatchObject({
        step: "rush",
        draftOrderId: order.id,
        offerVersion: 2,
      });
      expect(refreshed?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
      const refreshedPrompt = latestOfferPrompt(world);
      expect(combinedText([refreshedPrompt])).toContain(persianTotal);

      const freshMark = world.gateway.messages.length;
      await sendCallback(world, buttonData(refreshedPrompt, label));
      const frozen = await world.orders.get(order.id);
      expect(frozen).toMatchObject({
        rush,
        quoteVersion: 2,
        totalStars: total,
        depositStars: half,
        finalPaymentStars: half,
      });
      expect(invoiceEnsureJobs(world, order.id)).toHaveLength(1);
      await runDueJobs(world);
      const invoices = invoicesFor(world, order.id);
      expect(invoices).toHaveLength(1);
      expect(invoices[0]).toMatchObject({ amountStars: half });
      expect(combinedText(messagesSince(world, freshMark))).toContain(persianHalf);
    },
  );

  it("binds the latest version without another prompt when only fee or another Degree changes", async () => {
    const order = makeTicket05Draft({
      id: uuid(5220),
      customerPhone: "+989120005220",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);

    const { conversation } = await beginPendingOffer(world, order);
    expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    const offerId = conversation!.offerId;

    await world.publishPrices({ revisionFee: 125 });
    await world.publishPrices({ clinicalBase: 1200 });

    const mark = world.gateway.messages.length;
    await sendCallback(world, `rush:${offerId}:no`);

    expect(combinedText(messagesSince(world, mark))).not.toContain(
      "قیمت‌ها تغییر کرده‌اند",
    );
    const frozen = await world.orders.get(order.id);
    expect(frozen).toMatchObject({
      rush: false,
      quoteVersion: 3,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    const after = await world.conversations.get(CUSTOMER_CHAT);
    expect(after?.offerId ?? null).toBeNull();
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(1);
    await runDueJobs(world);
    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ amountStars: 400 });
  });

  it("keeps a quoted Rush split at 475 + 475 after a base raise and resumes and edits Title without live Pricing", async () => {
    const order = makeTicket05Draft({
      id: uuid(5230),
      customerPhone: "+989120005230",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);

    const { conversation } = await beginPendingOffer(world, order);
    expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    const prompt = latestOfferPrompt(world);
    await sendCallback(world, buttonData(prompt, "عجله دارم"));
    expect(await world.orders.get(order.id)).toMatchObject({
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });

    await world.publishPrices({ professionalBase: 900 });
    world.removePricingPointer();

    expect(await world.orders.get(order.id)).toMatchObject({
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    await runDueJobs(world);
    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ amountStars: 475 });

    const resumeMark = world.gateway.messages.length;
    await sendCallback(world, "order:resume:" + order.id);
    const resumeText = combinedText(messagesSince(world, resumeMark));
    expect(resumeText).toContain("۹۵۰");
    expect(resumeText).toContain("۴۷۵");

    const editMark = world.gateway.messages.length;
    await sendCallback(world, "order:edit:" + order.id);
    await sendMessage(world, "عنوان تازه");
    expect(combinedText(messagesSince(world, editMark))).toBeTruthy();
    const edited = await world.orders.get(order.id);
    expect(edited).toMatchObject({
      title: "عنوان تازه",
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
  });
});
