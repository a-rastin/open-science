import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  MAJOR_PROMPT,
  PRICING_UNAVAILABLE_TEXT,
  RUSH_PROMPT_TEXT,
  STUDENT_NAME_PROMPT,
  TITLE_PROMPT,
  bindCustomer,
  combinedText,
  degreeChoiceButtons,
  degreeChoiceLabels,
  findDegreeChoiceData,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket06World,
  makeDraft,
  messagesSince,
  openDegreeSwitchPrompt,
  openOrderDetail,
  publishPricesViaDashboard,
  resumeOrderAction,
  rushButtons,
  sendCallbackSafely,
  sendText,
  switchActionButton,
  uuid,
} from "./spec-09-ticket-06-harness";

const PRESERVED_NAMES = {
  studentName: "سارا احمدی",
  supervisorNames: "دکتر رضا محمدی",
  advisorNames: "دکتر مریم حسینی",
  advisorAnswered: true,
};

function seedSwitchDraft(overrides = {}) {
  const draft = makeDraft({
    id: uuid(6621),
    customerPhone: CUSTOMER_PHONE,
    university: "دانشگاه تهران",
    degree: "phd",
    major: "مهندسی برق",
    title: "عنوان پروژه",
    ...PRESERVED_NAMES,
    ...overrides,
  });
  return draft;
}

function switchActionData(button) {
  return button.callback_data ?? button.callbackData ?? button.data;
}

describe("spec-09-ticket-06 Degree switch", () => {
  it("switches an unquoted Draft to an enabled Degree, retires the previous equal-total Price Offer, preserves answers, and rejects stale clicks", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = seedSwitchDraft({ id: uuid(6621) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    expect(started.text).toContain(RUSH_PROMPT_TEXT);
    expect(started.text).toMatch(/عادی:\s*۸۰۰ ستاره/);
    expect(started.text).toMatch(/عجله دارم:\s*۹۵۰ ستاره/);
    const oldOffer = latestRushOffer(started.messages);

    const switchMessages = await openDegreeSwitchPrompt(world, draft.id);
    const oldPhdData = findDegreeChoiceData(switchMessages, "PhD");
    const professionalData = findDegreeChoiceData(
      switchMessages,
      "دکتری حرفه‌ای",
    );
    const switched = await sendCallbackSafely(world, professionalData);
    expect(switched.thrown).toBeNull();
    expect(switched.text).toContain(RUSH_PROMPT_TEXT);
    expect(switched.text).toMatch(/عادی:\s*۸۰۰ ستاره/);
    expect(switched.text).toMatch(/عجله دارم:\s*۹۵۰ ستاره/);
    const newOffer = latestRushOffer(switched.messages);
    expect(newOffer.offerId).not.toBe(oldOffer.offerId);

    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerId: newOffer.offerId,
      offerVersion: 1,
    });
    expect(await world.orders.get(draft.id)).toMatchObject({
      degree: "professional_doctorate",
      university: "دانشگاه تهران",
      major: "مهندسی برق",
      title: "عنوان پروژه",
      ...PRESERVED_NAMES,
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });

    const oldOfferClick = await sendCallbackSafely(world, oldOffer.no.data);
    if (oldOfferClick.thrown) {
      expect((oldOfferClick.thrown as { code?: string }).code).toBeTruthy();
    } else {
      expect(oldOfferClick.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(await world.orders.get(draft.id)).toMatchObject({
      degree: "professional_doctorate",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);

    const staleDegree = await sendCallbackSafely(world, oldPhdData);
    if (staleDegree.thrown) {
      expect((staleDegree.thrown as { code?: string }).code).toBeTruthy();
    } else {
      expect(staleDegree.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(await world.orders.get(draft.id)).toMatchObject({
      degree: "professional_doctorate",
      university: "دانشگاه تهران",
      major: "مهندسی برق",
      title: "عنوان پروژه",
      ...PRESERVED_NAMES,
    });
    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerId: newOffer.offerId,
    });

    const bound = await sendCallbackSafely(world, newOffer.no.data);
    expect(bound.thrown).toBeNull();
    expect(bound.text).toMatch(/مبلغ کل:\s*۸۰۰ ستاره/);
    expect(bound.text).toMatch(/پیش‌پرداخت:\s*۴۰۰ ستاره/);
    expect(bound.text).toMatch(/تسویه نهایی:\s*۴۰۰ ستاره/);
    expect(await world.orders.get(draft.id)).toMatchObject({
      degree: "professional_doctorate",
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

  it("resumes at the first gap after a switch and preserves answers including a skipped Advisor", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = seedSwitchDraft({
      id: uuid(6622),
      major: null,
      title: "عنوان حفظ‌شده",
      studentName: "علی کریمی",
      supervisorNames: "دکتر نادری",
      advisorNames: null,
      advisorAnswered: true,
    });
    world.ordersRepository.seed(draft);

    const switchMessages = await openDegreeSwitchPrompt(world, draft.id);
    const mastersData = findDegreeChoiceData(
      switchMessages,
      "کارشناسی ارشد",
    );
    const switched = await sendCallbackSafely(world, mastersData);
    expect(switched.thrown).toBeNull();
    expect(switched.text).toContain(MAJOR_PROMPT);
    expect(switched.text).not.toContain(RUSH_PROMPT_TEXT);
    expect(await world.orders.get(draft.id)).toMatchObject({
      degree: "masters",
      university: "دانشگاه تهران",
      major: null,
      title: "عنوان حفظ‌شده",
      studentName: "علی کریمی",
      supervisorNames: "دکتر نادری",
      advisorNames: null,
      advisorAnswered: true,
      rush: null,
      quoteVersion: null,
      totalStars: null,
    });
    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "major",
      draftOrderId: draft.id,
    });

    const mark = world.gateway.messages.length;
    await sendText(world, "علوم کامپیوتر");
    const reply = combinedText(messagesSince(world, mark));
    expect(reply).toContain(RUSH_PROMPT_TEXT);
    expect(reply).toMatch(/عادی:\s*۷۰۰ ستاره/);
    expect(reply).toMatch(/عجله دارم:\s*۸۵۰ ستاره/);
    expect(reply).not.toContain(TITLE_PROMPT);
    expect(reply).not.toContain(STUDENT_NAME_PROMPT);
    expect(await world.orders.get(draft.id)).toMatchObject({
      degree: "masters",
      major: "علوم کامپیوتر",
      title: "عنوان حفظ‌شده",
      studentName: "علی کریمی",
      supervisorNames: "دکتر نادری",
      advisorNames: null,
      advisorAnswered: true,
    });
  });

  it("refuses a switch to a now-disabled Degree and preserves the saved Degree and answers", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = seedSwitchDraft({ id: uuid(6623) });
    world.ordersRepository.seed(draft);

    const switchMessages = await openDegreeSwitchPrompt(world, draft.id);
    const clinicalData = findDegreeChoiceData(
      switchMessages,
      "دکتری تخصصی بالینی",
    );
    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      enabled: { clinical: "0" },
    });

    const result = await sendCallbackSafely(world, clinicalData);
    if (result.thrown) {
      expect(result.thrown).toMatchObject({ code: "DEGREE_DISABLED" });
    } else {
      expect(result.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(result.text).not.toContain(RUSH_PROMPT_TEXT);
    if (degreeChoiceButtons(result.messages).length > 0) {
      expect(degreeChoiceLabels(result.messages)).not.toContain(
        "دکتری تخصصی بالینی",
      );
    }
    expect(await world.orders.get(draft.id)).toMatchObject({
      degree: "phd",
      university: "دانشگاه تهران",
      major: "مهندسی برق",
      title: "عنوان پروژه",
      ...PRESERVED_NAMES,
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  });

  it("preserves the saved Degree and creates no offer when pricing is unavailable during a switch", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = seedSwitchDraft({ id: uuid(6624) });
    world.ordersRepository.seed(draft);

    const switchMessages = await openDegreeSwitchPrompt(world, draft.id);
    const mastersData = findDegreeChoiceData(
      switchMessages,
      "کارشناسی ارشد",
    );
    world.pricingRepository.setCurrent(null);

    const result = await sendCallbackSafely(world, mastersData);
    if (result.thrown) {
      expect(result.thrown).toMatchObject({ code: "PRICING_UNAVAILABLE" });
    } else {
      expect(result.text).toContain(PRICING_UNAVAILABLE_TEXT);
    }
    expect(result.text).not.toContain(RUSH_PROMPT_TEXT);
    expect(rushButtons(result.messages)).toEqual([]);
    expect(await world.orders.get(draft.id)).toMatchObject({
      degree: "phd",
      university: "دانشگاه تهران",
      major: "مهندسی برق",
      title: "عنوان پروژه",
      ...PRESERVED_NAMES,
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoicesForOrder(world, draft.id)).toEqual([]);
    expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  });

  it("never switches a quoted Draft and rejects a stale switch action without changing the frozen Quote", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = seedSwitchDraft({ id: uuid(6625) });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    const offer = latestRushOffer(started.messages);

    const unquotedDetail = await openOrderDetail(world, draft.id);
    const switchButton = switchActionButton(unquotedDetail);
    expect(
      switchButton,
      "an unquoted Draft must expose a Degree switch action",
    ).toBeTruthy();
    if (!switchButton) return;
    const staleSwitchData = switchActionData(switchButton);

    const quoted = await sendCallbackSafely(world, offer.no.data);
    expect(quoted.thrown).toBeNull();
    expect(quoted.text).toMatch(/مبلغ کل:\s*۸۰۰ ستاره/);
    const frozen = await world.orders.get(draft.id);
    expect(frozen).toMatchObject({
      degree: "phd",
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
      ...PRESERVED_NAMES,
    });

    const quotedDetail = await openOrderDetail(world, draft.id);
    expect(switchActionButton(quotedDetail)).toBeUndefined();

    const attempt = await sendCallbackSafely(world, staleSwitchData);
    if (attempt.thrown) {
      expect((attempt.thrown as { code?: string }).code).toBeTruthy();
    } else {
      expect(attempt.text).toMatch(/[\u0600-\u06FF]/);
    }
    expect(await world.orders.get(draft.id)).toEqual(frozen);
    expect(invoicesForOrder(world, draft.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 400 }),
    ]);
  });
});
