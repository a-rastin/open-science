import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  PRICES_CHANGED_TEXT,
  bindCustomer,
  completeDraft,
  guardTelegramCallsOutsideTransactions,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket06World,
  persianDigits,
  publishPricesViaDashboard,
  resumeOrderAction,
  runDueJobs,
  sendCallbackSafely,
  uuid,
} from "./spec-09-ticket-07-harness";

describe("spec-09-ticket-07 quote freeze and single obligation", () => {
  it("binds the applicable version for equal pairs despite intervening publications", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7301) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const offer = latestRushOffer(started.messages);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { revision_fee: "175" },
    });
    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { clinical_base: "1200" },
    });

    const bound = await sendCallbackSafely(world, offer.no.data);
    expect(bound.thrown).toBeNull();
    expect(bound.text).not.toContain(PRICES_CHANGED_TEXT);
    expect(bound.text).toMatch(/مبلغ کل:\s*۸۰۰ ستاره/);
    expect(bound.text).toMatch(/پیش‌پرداخت:\s*۴۰۰ ستاره/);
    expect(bound.text).toMatch(/تسویه نهایی:\s*۴۰۰ ستاره/);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: false,
      quoteVersion: 3,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    const clearedConversation = await world.conversations.get(CUSTOMER_CHAT);
    expect(clearedConversation).toMatchObject({
      step: "quote",
      draftOrderId: draft.id,
    });
    expect(clearedConversation?.offerId ?? null).toBeNull();
    expect(clearedConversation?.offerVersion ?? null).toBeNull();
    expect(invoiceEnsureJobsFor(world, draft.id)).toHaveLength(1);
    await runDueJobs(world);
    expect(invoicesForOrder(world, draft.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 400 }),
    ]);
  });

  it("freezes Rush at 1,000 as 500 + 500, clears the offer, queues one Deposit obligation, and calls Telegram outside the transaction", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "800", rush_surcharge: "200" },
    });
    const draft = completeDraft({ id: uuid(7302) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    expect(started.text).toMatch(
      new RegExp("عادی:\\s*" + persianDigits(800) + " ستاره"),
    );
    expect(started.text).toMatch(
      new RegExp("عجله دارم:\\s*" + persianDigits(1000) + " ستاره"),
    );
    const offer = latestRushOffer(started.messages);
    const { violations } = guardTelegramCallsOutsideTransactions(world);

    const bound = await sendCallbackSafely(world, offer.yes.data);
    expect(bound.thrown).toBeNull();
    expect(bound.text).toMatch(/مبلغ کل:\s*۱۰۰۰ ستاره/);
    expect(bound.text).toMatch(/پیش‌پرداخت:\s*۵۰۰ ستاره/);
    expect(bound.text).toMatch(/تسویه نهایی:\s*۵۰۰ ستاره/);

    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: true,
      quoteVersion: 2,
      totalStars: 1000,
      depositStars: 500,
      finalPaymentStars: 500,
    });
    const clearedConversation = await world.conversations.get(CUSTOMER_CHAT);
    expect(clearedConversation).toMatchObject({
      step: "quote",
      draftOrderId: draft.id,
    });
    expect(clearedConversation?.offerId ?? null).toBeNull();
    expect(clearedConversation?.offerVersion ?? null).toBeNull();
    expect(invoiceEnsureJobsFor(world, draft.id)).toHaveLength(1);
    expect(invoicesForOrder(world, draft.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 500 }),
    ]);
    await runDueJobs(world);
    expect(invoicesForOrder(world, draft.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 500 }),
    ]);
    expect(invoicesForOrder(world, draft.id)).toHaveLength(1);
    expect(violations).toEqual([]);
  });

  it("rolls back the clear and freeze atomically when queuing Deposit work fails", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7303) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const offer = latestRushOffer(started.messages);

    world.scheduler.failNextSchedule = true;
    const result = await sendCallbackSafely(world, offer.no.data);
    expect(result.thrown).toBeTruthy();

    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      state: "draft",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    await expect(world.conversations.get(CUSTOMER_CHAT)).resolves.toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerId: offer.offerId,
      offerVersion: 1,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  });

  it("cannot bind twice or create a second Deposit obligation from duplicate or competing clicks", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completeDraft({ id: uuid(7304) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const offer = latestRushOffer(started.messages);

    const first = await sendCallbackSafely(world, offer.no.data);
    expect(first.thrown).toBeNull();
    const afterFirst = await world.orders.get(draft.id);
    expect(afterFirst).toMatchObject({
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });

    const duplicate = await sendCallbackSafely(world, offer.yes.data);
    expect(duplicate.text).not.toContain("پیش‌فاکتور");
    await expect(world.orders.get(draft.id)).resolves.toEqual(afterFirst);
    expect(invoiceEnsureJobsFor(world, draft.id)).toHaveLength(1);
    expect(invoicesForOrder(world, draft.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 400 }),
    ]);

    const { world: raceWorld } = await loginSpec09Ticket06World({
      concurrentTransactions: true,
    });
    bindCustomer(raceWorld);
    const raceDraft = completeDraft({ id: uuid(7305) });
    raceWorld.ordersRepository.seed(raceDraft);
    const raceStarted = await resumeOrderAction(raceWorld, raceDraft.id);
    expect(raceStarted.thrown).toBeNull();
    const raceOffer = latestRushOffer(raceStarted.messages);

    const outcomes = await Promise.all([
      sendCallbackSafely(raceWorld, raceOffer.no.data),
      sendCallbackSafely(raceWorld, raceOffer.yes.data),
    ]);
    expect(outcomes).toHaveLength(2);

    const frozen = await raceWorld.orders.get(raceDraft.id);
    expect([false, true]).toContain(frozen?.rush);
    expect(frozen).toMatchObject({
      quoteVersion: 1,
      totalStars: frozen?.rush ? 950 : 800,
      depositStars: frozen?.rush ? 475 : 400,
      finalPaymentStars: frozen?.rush ? 475 : 400,
    });
    const clearedRaceConversation =
      await raceWorld.conversations.get(CUSTOMER_CHAT);
    expect(clearedRaceConversation).toMatchObject({
      step: "quote",
      draftOrderId: raceDraft.id,
    });
    expect(clearedRaceConversation?.offerId ?? null).toBeNull();
    expect(clearedRaceConversation?.offerVersion ?? null).toBeNull();
    expect(invoiceEnsureJobsFor(raceWorld, raceDraft.id)).toHaveLength(1);
    const raceInvoices = invoicesForOrder(raceWorld, raceDraft.id, "deposit");
    expect(raceInvoices).toHaveLength(1);
    expect(raceInvoices[0]).toMatchObject({
      amountStars: frozen?.rush ? 475 : 400,
    });
    await runDueJobs(raceWorld);
    expect(invoicesForOrder(raceWorld, raceDraft.id)).toHaveLength(1);
    expect(invoiceEnsureJobsFor(raceWorld, raceDraft.id)).toHaveLength(1);
  });
});
