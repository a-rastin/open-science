import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  PRICES_CHANGED_TEXT,
  PRICING_UNAVAILABLE_TEXT,
  RUSH_PROMPT_TEXT,
  allDisabledSwitches,
  allEnabledSwitches,
  armConversationLock,
  armOrderLock,
  armPointerShareLock,
  bindCustomer,
  completeDraft,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket06World,
  messagesSince,
  persianDigits,
  publishPricesViaDashboard,
  resumeOrderAction,
  rushButtons,
  sendCallbackSafely,
  uuid,
} from "./spec-09-ticket-07-harness";

describe("spec-09-ticket-07 total recheck before choice", () => {
  it("re-enables PhD at 800 + 200 after showing 800/950 and replaces even a standard click without binding", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7201) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    expect(started.text).toContain(RUSH_PROMPT_TEXT);
    expect(started.text).toMatch(
      new RegExp("عادی:\\s*" + persianDigits(800) + " ستاره"),
    );
    expect(started.text).toMatch(
      new RegExp("عجله دارم:\\s*" + persianDigits(950) + " ستاره"),
    );
    const oldOffer = latestRushOffer(started.messages);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "900", rush_surcharge: "200" },
      enabled: allDisabledSwitches(),
    });
    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "800", rush_surcharge: "200" },
      enabled: allEnabledSwitches(),
    });

    const result = await sendCallbackSafely(world, oldOffer.no.data);
    expect(result.thrown).toBeNull();
    expect(result.text).toContain(PRICES_CHANGED_TEXT);
    expect(result.text).toMatch(
      new RegExp("عادی:\\s*" + persianDigits(800) + " ستاره"),
    );
    expect(result.text).toMatch(
      new RegExp("عجله دارم:\\s*" + persianDigits(1000) + " ستاره"),
    );
    expect(result.text).not.toContain(persianDigits(900));
    expect(result.text).not.toContain(persianDigits(1100));
    const refreshed = latestRushOffer(result.messages);
    expect(refreshed.offerId).not.toBe(oldOffer.offerId);

    await expect(world.conversations.get(CUSTOMER_CHAT)).resolves.toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerId: refreshed.offerId,
      offerVersion: 3,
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

  it("requires a fresh choice when the standard total changes while the Rush total is unchanged", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7202) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const oldOffer = latestRushOffer(started.messages);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "750", rush_surcharge: "200" },
    });

    const result = await sendCallbackSafely(world, oldOffer.no.data);
    expect(result.thrown).toBeNull();
    expect(result.text).toContain(PRICES_CHANGED_TEXT);
    expect(result.text).toMatch(
      new RegExp("عادی:\\s*" + persianDigits(750) + " ستاره"),
    );
    expect(result.text).toMatch(
      new RegExp("عجله دارم:\\s*" + persianDigits(950) + " ستاره"),
    );
    const refreshed = latestRushOffer(result.messages);
    expect(refreshed.offerId).not.toBe(oldOffer.offerId);
    await expect(world.conversations.get(CUSTOMER_CHAT)).resolves.toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerId: refreshed.offerId,
      offerVersion: 2,
    });
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);

    const fresh = await sendCallbackSafely(world, refreshed.no.data);
    expect(fresh.thrown).toBeNull();
    expect(fresh.text).toMatch(/مبلغ کل:\s*۷۵۰ ستاره/);
    expect(fresh.text).toMatch(/پیش‌پرداخت:\s*۳۷۵ ستاره/);
    expect(fresh.text).toMatch(/تسویه نهایی:\s*۳۷۵ ستاره/);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: false,
      quoteVersion: 2,
      totalStars: 750,
      depositStars: 375,
      finalPaymentStars: 375,
    });
    expect(invoicesForOrder(world, draft.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 375 }),
    ]);
  });

  it("fails closed without binding when required pricing is missing at choice time", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7203) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const offer = latestRushOffer(started.messages);

    world.pricingRepository.setCurrent(null);
    const result = await sendCallbackSafely(world, offer.no.data);
    if (result.thrown) {
      expect(result.thrown).toMatchObject({ code: "PRICING_UNAVAILABLE" });
    } else {
      expect(result.text).toContain(PRICING_UNAVAILABLE_TEXT);
    }
    expect(result.text).not.toContain(RUSH_PROMPT_TEXT);
    expect(rushButtons(result.messages)).toEqual([]);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  });

  it("fails closed without binding when the saved paused Degree has no enabled history", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7204) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const offer = latestRushOffer(started.messages);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "900", rush_surcharge: "200" },
      enabled: allDisabledSwitches(),
    });
    world.pricingRepository.versions.delete(1);

    const result = await sendCallbackSafely(world, offer.no.data);
    if (result.thrown) {
      expect(result.thrown).toMatchObject({ code: "PRICING_UNAVAILABLE" });
    } else {
      expect(result.text).toContain(PRICING_UNAVAILABLE_TEXT);
    }
    expect(result.text).not.toContain(PRICES_CHANGED_TEXT);
    expect(rushButtons(result.messages)).toEqual([]);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  });

  it.each([
    { boundary: "conversation", id: 7221 },
    { boundary: "order", id: 7222 },
    { boundary: "pointer", id: 7223 },
  ])(
    "sees a publication committed while locking the $boundary before comparing totals",
    async ({ boundary, id }) => {
      const { world, login, cookie } = await loginSpec09Ticket06World({
        concurrentTransactions: true,
      });
      bindCustomer(world);
      const draft = completeDraft({ id: uuid(id) });
      world.ordersRepository.seed(draft);

      const started = await resumeOrderAction(world, draft.id);
      expect(started.thrown).toBeNull();
      const offer = latestRushOffer(started.messages);

      const publishUpdatedTotals = async () => {
        await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
          amounts: { phd_base: "800", rush_surcharge: "200" },
        });
      };
      if (boundary === "conversation") {
        armConversationLock(world, async (chatId) => {
          if (chatId === CUSTOMER_CHAT) await publishUpdatedTotals();
        });
      } else if (boundary === "order") {
        armOrderLock(world, publishUpdatedTotals);
      } else {
        armPointerShareLock(world, publishUpdatedTotals);
      }

      const result = await sendCallbackSafely(world, offer.no.data);
      expect(result.thrown).toBeNull();
      expect(result.text).toContain(PRICES_CHANGED_TEXT);
      expect(result.text).toMatch(
        new RegExp("عجله دارم:\\s*" + persianDigits(1000) + " ستاره"),
      );
      const refreshed = latestRushOffer(result.messages);
      expect(refreshed.offerId).not.toBe(offer.offerId);
      await expect(
        world.conversations.get(CUSTOMER_CHAT),
      ).resolves.toMatchObject({
        step: "rush",
        draftOrderId: draft.id,
        offerId: refreshed.offerId,
        offerVersion: 2,
      });
      await expect(world.orders.get(draft.id)).resolves.toMatchObject({
        rush: null,
        quoteVersion: null,
        totalStars: null,
      });
      expect(invoicesForOrder(world, draft.id)).toEqual([]);
      expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
      const staleMessages = messagesSince(world, 0);
      expect(staleMessages.length).toBeGreaterThan(0);
    },
  );
});
