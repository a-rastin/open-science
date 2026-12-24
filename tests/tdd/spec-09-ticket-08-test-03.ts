import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  OTHER_CUSTOMER_CHAT,
  OTHER_CUSTOMER_PHONE,
  OTHER_CUSTOMER_USER,
  bindCustomer,
  bindOtherCustomer,
  completeDraft,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket08World,
  makeQuotedDraft,
  pendingRushPromptJobs,
  persianDigits,
  publishPricesViaDashboard,
  runDueJobs,
  runIntakeUpgrade,
  rushButtons,
  sendCallbackSafely,
  uuid,
} from "./spec-09-ticket-08-harness";

describe("spec-09-ticket-08 refreshed unbound offers and reruns", () => {
  it("refreshes an unbound offer, rejects its old buttons, and activates the fresh buttons", async () => {
    const { world, login, cookie } = await loginSpec09Ticket08World();
    bindCustomer(world);
    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "900", rush_surcharge: "200" },
    });
    const draft = completeDraft({
      id: uuid(8301),
      customerPhone: CUSTOMER_PHONE,
      degree: "phd",
      major: "مهندسی برق",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    world.ordersRepository.seed(draft);
    const oldOfferId = uuid(8391);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: draft.id,
      offerId: oldOfferId,
      offerVersion: 1,
      offerDegree: "phd",
    });

    await runIntakeUpgrade(world);

    const conversation = await world.conversations.get(CUSTOMER_CHAT);
    expect(conversation).toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerVersion: 3,
      offerDegree: "phd",
    });
    expect(conversation.offerId).toBeTruthy();
    expect(conversation.offerId).not.toBe(oldOfferId);

    const promptJobs = pendingRushPromptJobs(world, CUSTOMER_CHAT);
    expect(promptJobs).toHaveLength(1);

    await runDueJobs(world);
    const freshOffer = latestRushOffer(world.gateway.messages);
    expect(freshOffer.offerId).toBe(conversation.offerId);
    const refreshedMessages = world.gateway.messages.filter((message: any) =>
      rushButtons([message]).length > 0,
    );
    expect(refreshedMessages).toHaveLength(1);
    expect(refreshedMessages[0].text).toContain(persianDigits(900));
    expect(refreshedMessages[0].text).toContain(persianDigits(1100));

    const oldClick = await sendCallbackSafely(
      world,
      "rush:" + oldOfferId + ":no",
    );
    expect(oldClick.text).not.toContain("پیش‌فاکتور");
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);

    const freshClick = await sendCallbackSafely(
      world,
      "rush:" + conversation.offerId + ":no",
    );
    expect(freshClick.text).toMatch(/مبلغ کل:\s*۹۰۰ ستاره/);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      rush: false,
      quoteVersion: 3,
      totalStars: 900,
      depositStars: 450,
      finalPaymentStars: 450,
    });
    expect(invoicesForOrder(world, draft.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 450 }),
    ]);
  });

  it("never refreshes or reopens a quoted Draft's offer and rejects its old buttons", async () => {
    const { world } = await loginSpec09Ticket08World();
    bindOtherCustomer(world);
    const quoted = makeQuotedDraft({
      id: uuid(8302),
      customerPhone: OTHER_CUSTOMER_PHONE,
      degree: "professional_doctorate",
      major: "medicine",
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    world.ordersRepository.seed(quoted);
    const oldOfferId = uuid(8392);
    await world.conversations.save({
      chatId: OTHER_CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: quoted.id,
      offerId: oldOfferId,
      offerVersion: 1,
      offerDegree: "professional_doctorate",
    });

    await runIntakeUpgrade(world);

    await expect(world.orders.get(quoted.id)).resolves.toMatchObject({
      major: "پزشکی",
      degree: "professional_doctorate",
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    expect(pendingRushPromptJobs(world, OTHER_CUSTOMER_CHAT)).toEqual([]);
    expect(invoicesForOrder(world, quoted.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, quoted.id)).toEqual([]);

    const oldClick = await sendCallbackSafely(
      world,
      "rush:" + oldOfferId + ":no",
      OTHER_CUSTOMER_CHAT,
      OTHER_CUSTOMER_USER,
    );
    expect(oldClick.text).not.toContain("پیش‌فاکتور");
    await expect(world.orders.get(quoted.id)).resolves.toMatchObject({
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    expect(invoicesForOrder(world, quoted.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, quoted.id)).toEqual([]);
  });

  it("reruns preserve converted text, never reopen a Quote, and never duplicate pending work", async () => {
    const { world } = await loginSpec09Ticket08World();
    bindCustomer(world);
    bindOtherCustomer(world);

    const unquoted = completeDraft({
      id: uuid(8303),
      customerPhone: CUSTOMER_PHONE,
      degree: "professional_doctorate",
      major: "medicine",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    world.ordersRepository.seed(unquoted);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: unquoted.id,
      offerId: uuid(8393),
      offerVersion: 1,
      offerDegree: "professional_doctorate",
    });

    const quoted = makeQuotedDraft({
      id: uuid(8304),
      customerPhone: OTHER_CUSTOMER_PHONE,
      degree: "professional_doctorate",
      major: "dentistry",
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    world.ordersRepository.seed(quoted);
    await world.conversations.save({
      chatId: OTHER_CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: quoted.id,
      offerId: uuid(8394),
      offerVersion: 1,
      offerDegree: "professional_doctorate",
    });

    await runIntakeUpgrade(world);
    const afterFirst = {
      unquoted: await world.orders.get(unquoted.id),
      quoted: await world.orders.get(quoted.id),
      conversation: await world.conversations.get(CUSTOMER_CHAT),
      jobCount: world.scheduler.jobs.length,
      pendingCount: world.scheduler.jobs.filter(
        (job: any) => job.status === "pending",
      ).length,
    };

    await runIntakeUpgrade(world);

    await expect(world.orders.get(unquoted.id)).resolves.toEqual(
      expect.objectContaining({
        major: "پزشکی",
        degree: "professional_doctorate",
        rush: null,
        quoteVersion: null,
        totalStars: null,
        depositStars: null,
        finalPaymentStars: null,
      }),
    );
    await expect(world.conversations.get(CUSTOMER_CHAT)).resolves.toEqual(
      afterFirst.conversation,
    );
    await expect(world.orders.get(quoted.id)).resolves.toEqual(
      expect.objectContaining({
        major: "دندان پزشکی",
        quoteVersion: 1,
        totalStars: 800,
        depositStars: 400,
        finalPaymentStars: 400,
      }),
    );
    expect(invoicesForOrder(world, quoted.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, quoted.id)).toEqual([]);
    expect(world.scheduler.jobs.length).toBe(afterFirst.jobCount);
    expect(
      world.scheduler.jobs.filter((job: any) => job.status === "pending"),
    ).toHaveLength(afterFirst.pendingCount);
    expect(pendingRushPromptJobs(world, CUSTOMER_CHAT)).toHaveLength(1);
    expect(pendingRushPromptJobs(world, OTHER_CUSTOMER_CHAT)).toEqual([]);
    const dedupeKeys = world.scheduler.jobs.map((job: any) => job.dedupeKey);
    expect(new Set(dedupeKeys).size).toBe(dedupeKeys.length);

    await runDueJobs(world);
    const rushMessages = world.gateway.messages.filter(
      (message: any) => rushButtons([message]).length > 0,
    );
    expect(rushMessages).toHaveLength(1);
    expect(rushMessages[0].chatId).toBe(CUSTOMER_CHAT);
  });
});
