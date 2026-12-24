import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  OTHER_CUSTOMER_CHAT,
  OTHER_CUSTOMER_USER,
  PRICES_CHANGED_TEXT,
  RUSH_PROMPT_TEXT,
  armOrderLock,
  bindCustomer,
  bindOtherCustomer,
  combinedText,
  completeDraft,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket06World,
  makeDraft,
  messagesSince,
  persianDigits,
  publishPricesViaDashboard,
  resumeOrderAction,
  rushButtons,
  sendCallbackSafely,
  uuid,
} from "./spec-09-ticket-07-harness";

describe("spec-09-ticket-07 offer identity guards", () => {
  it("rejects a Rush action for a stale Degree after the Draft's Degree changes", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7101) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    expect(started.text).toContain(RUSH_PROMPT_TEXT);
    const offer = latestRushOffer(started.messages);

    await world.orders.updateDraft(draft.id, {
      degree: "professional_doctorate",
    });

    const result = await sendCallbackSafely(world, offer.no.data);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      degree: "professional_doctorate",
      state: "draft",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    if (result.thrown) {
      expect(result.thrown).toMatchObject({ code: "STALE_OFFER" });
    } else {
      expect(result.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(result.text).not.toContain("پیش‌فاکتور");
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
    expect((await world.conversations.get(CUSTOMER_CHAT))?.step).not.toBe(
      "quote",
    );
  });

  it("rejects a stale Degree offer when the Degree changes under the Order lock", async () => {
    const { world } = await loginSpec09Ticket06World({
      concurrentTransactions: true,
    });
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7102) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const offer = latestRushOffer(started.messages);

    armOrderLock(world, async () => {
      await world.orders.updateDraft(draft.id, {
        degree: "professional_doctorate",
      });
    });

    const result = await sendCallbackSafely(world, offer.no.data);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      degree: "professional_doctorate",
      state: "draft",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    if (result.thrown) {
      expect(result.thrown).toMatchObject({ code: "STALE_OFFER" });
    } else {
      expect(result.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(result.text).not.toContain("پیش‌فاکتور");
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  });

  it("cannot replace a newer offer or invoice with a stale button after a price refresh", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7103) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    expect(started.text).toContain(RUSH_PROMPT_TEXT);
    const firstOffer = latestRushOffer(started.messages);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "900", rush_surcharge: "200" },
    });

    const refreshed = await sendCallbackSafely(world, firstOffer.no.data);
    expect(refreshed.thrown).toBeNull();
    expect(refreshed.text).toContain(PRICES_CHANGED_TEXT);
    expect(refreshed.text).toMatch(
      new RegExp("عادی:\\s*" + persianDigits(900) + " ستاره"),
    );
    expect(refreshed.text).toMatch(
      new RegExp("عجله دارم:\\s*" + persianDigits(1100) + " ستاره"),
    );
    const secondOffer = latestRushOffer(refreshed.messages);
    expect(secondOffer.offerId).not.toBe(firstOffer.offerId);
    await expect(world.conversations.get(CUSTOMER_CHAT)).resolves.toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerId: secondOffer.offerId,
      offerVersion: 2,
    });

    const mark = world.gateway.messages.length;
    const stale = await sendCallbackSafely(world, firstOffer.yes.data);
    expect(stale.text).not.toContain(PRICES_CHANGED_TEXT);
    expect(stale.text).not.toContain("پیش‌فاکتور");
    const staleMessages = messagesSince(world, mark);
    expect(combinedText(staleMessages)).toMatch(/[\u0600-\u06FF]/);
    expect(rushButtons(staleMessages)).toEqual([]);

    await expect(world.conversations.get(CUSTOMER_CHAT)).resolves.toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerId: secondOffer.offerId,
      offerVersion: 2,
    });
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      degree: "phd",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  });

  it("rejects Rush actions from an unverified chat or another Customer without retiring the owner's offer", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    bindOtherCustomer(world);
    const draft = completeDraft({
      id: uuid(7104),
      customerPhone: CUSTOMER_PHONE,
    });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const offer = latestRushOffer(started.messages);

    await world.conversations.save({
      chatId: OTHER_CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: draft.id,
      offerId: offer.offerId,
      offerVersion: 1,
    });
    const foreign = await sendCallbackSafely(
      world,
      offer.no.data,
      OTHER_CUSTOMER_CHAT,
      OTHER_CUSTOMER_USER,
    );
    if (foreign.thrown) {
      expect((foreign.thrown as { code?: string }).code).toBeTruthy();
    } else {
      expect(foreign.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(foreign.text).not.toContain("پیش‌فاکتور");

    const unverifiedChat = "unverified-chat-7";
    const unverifiedUser = "unverified-user-7";
    await world.conversations.save({
      chatId: unverifiedChat,
      step: "rush",
      draftOrderId: draft.id,
      offerId: offer.offerId,
      offerVersion: 1,
    });
    const unverified = await sendCallbackSafely(
      world,
      offer.no.data,
      unverifiedChat,
      unverifiedUser,
    );
    if (unverified.thrown) {
      expect(unverified.thrown).toMatchObject({ code: "CUSTOMER_UNVERIFIED" });
    } else {
      expect(unverified.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(unverified.text).not.toContain("پیش‌فاکتور");

    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      state: "draft",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);

    const bound = await sendCallbackSafely(world, offer.no.data);
    expect(bound.thrown).toBeNull();
    expect(bound.text).toMatch(/مبلغ کل:\s*۸۰۰ ستاره/);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    expect(invoicesForOrder(world, draft.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 400 }),
    ]);
  });

  it("rejects a Rush action on an incomplete Draft without binding or invoicing", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = makeDraft({
      id: uuid(7105),
      customerPhone: CUSTOMER_PHONE,
      university: "دانشگاه علوم پزشکی تهران",
      degree: "phd",
      major: null,
      title: "عنوان پایان‌نامه",
    });
    world.ordersRepository.seed(draft);
    const offerId = uuid(7905);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: draft.id,
      offerId,
      offerVersion: 1,
    });

    const result = await sendCallbackSafely(world, "rush:" + offerId + ":no");
    if (result.thrown) {
      expect((result.thrown as { code?: string }).code).toBeTruthy();
    } else {
      expect(result.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(result.text).not.toContain("پیش‌فاکتور");
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      state: "draft",
      major: null,
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  });
});
