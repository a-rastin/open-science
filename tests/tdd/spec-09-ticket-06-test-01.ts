import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  RUSH_PROMPT_TEXT,
  advanceToDegreePrompt,
  allDisabledSwitches,
  allEnabledSwitches,
  bindCustomer,
  combinedText,
  findDegreeChoiceData,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket06World,
  makeDraft,
  messagesSince,
  publishPricesViaDashboard,
  restartOperations,
  resumeOrderAction,
  sendCallback,
  sendCallbackSafely,
  sendText,
  uuid,
} from "./spec-09-ticket-06-harness";

describe("spec-09-ticket-06 saved Degree pricing during a pause", () => {
  it("shows the saved PhD pair from its last enabled version during a full pause and binds that immutable source", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);

    const degreeMessages = await advanceToDegreePrompt(world, {
      university: "دانشگاه تهران",
    });
    await sendCallback(world, findDegreeChoiceData(degreeMessages, "PhD"));
    await sendText(world, "مهندسی برق");
    const mark = world.gateway.messages.length;
    await sendText(world, "عنوان پایان‌نامه");
    const initialMessages = messagesSince(world, mark);

    expect(combinedText(initialMessages)).toContain(RUSH_PROMPT_TEXT);
    expect(combinedText(initialMessages)).toMatch(/عادی:\s*۸۰۰ ستاره/);
    expect(combinedText(initialMessages)).toMatch(/عجله دارم:\s*۹۵۰ ستاره/);
    latestRushOffer(initialMessages);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "900", rush_surcharge: "200" },
      enabled: allDisabledSwitches(),
    });
    const draft = await world.orders.findActiveForCustomer(CUSTOMER_PHONE);
    expect(draft).toBeTruthy();
    restartOperations(world);

    const resumed = await resumeOrderAction(world, draft!.id);
    expect(resumed.thrown).toBeNull();
    expect(resumed.text).toContain(RUSH_PROMPT_TEXT);
    expect(resumed.text).toMatch(/عادی:\s*۸۰۰ ستاره/);
    expect(resumed.text).toMatch(/عجله دارم:\s*۹۵۰ ستاره/);
    expect(resumed.text).not.toContain("۹۰۰");
    expect(resumed.text).not.toContain("۱۱۰۰");
    expect(resumed.text).not.toContain("۱۱۵۰");

    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "rush",
      draftOrderId: draft!.id,
      offerVersion: 1,
    });
    expect(await world.orders.get(draft!.id)).toMatchObject({
      degree: "phd",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });

    const resumedOffer = latestRushOffer(resumed.messages);
    const bound = await sendCallbackSafely(world, resumedOffer.no.data);
    expect(bound.thrown).toBeNull();
    expect(bound.text).toMatch(/مبلغ کل:\s*۸۰۰ ستاره/);
    expect(bound.text).toMatch(/پیش‌پرداخت:\s*۴۰۰ ستاره/);
    expect(bound.text).toMatch(/تسویه نهایی:\s*۴۰۰ ستاره/);
    expect(await world.orders.get(draft!.id)).toMatchObject({
      degree: "phd",
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    expect(invoicesForOrder(world, draft!.id, "deposit")).toEqual([
      expect.objectContaining({ amountStars: 400 }),
    ]);
  });

  it("takes both amounts from the latest enabled version at or below the pointer even when enabled rates changed before the pause", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);

    const degreeMessages = await advanceToDegreePrompt(world, {
      university: "دانشگاه تهران",
    });
    await sendCallback(world, findDegreeChoiceData(degreeMessages, "PhD"));
    await sendText(world, "مهندسی مواد");
    await sendText(world, "عنوان پژوهش");
    const draft = await world.orders.findActiveForCustomer(CUSTOMER_PHONE);
    expect(draft).toBeTruthy();

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "900", rush_surcharge: "200" },
      enabled: allEnabledSwitches(),
    });
    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "1000", rush_surcharge: "250" },
      enabled: allDisabledSwitches(),
    });

    const resumed = await resumeOrderAction(world, draft!.id);
    expect(resumed.thrown).toBeNull();
    expect(resumed.text).toMatch(/عادی:\s*۹۰۰ ستاره/);
    expect(resumed.text).toMatch(/عجله دارم:\s*۱۱۰۰ ستاره/);
    expect(resumed.text).not.toContain("۸۰۰");
    expect(resumed.text).not.toContain("۹۵۰");
    expect(resumed.text).not.toContain("۱۰۰۰");
    expect(resumed.text).not.toContain("۱۲۵۰");

    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "rush",
      draftOrderId: draft!.id,
      offerVersion: 2,
    });
  });

  it("uses current rates again when the saved disabled Degree is re-enabled", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = makeDraft({
      id: uuid(6603),
      customerPhone: CUSTOMER_PHONE,
      university: "دانشگاه تهران",
      degree: "phd",
      major: "مهندسی شیمی",
      title: "عنوان شیمی",
      studentName: "سارا احمدی",
      supervisorNames: "دکتر رضایی",
      advisorNames: null,
      advisorAnswered: true,
    });
    world.ordersRepository.seed(draft);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "900", rush_surcharge: "200" },
      enabled: allDisabledSwitches(),
    });
    const paused = await resumeOrderAction(world, draft.id);
    expect(paused.thrown).toBeNull();
    expect(paused.text).toMatch(/عادی:\s*۸۰۰ ستاره/);
    expect(paused.text).toMatch(/عجله دارم:\s*۹۵۰ ستاره/);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: { phd_base: "780", rush_surcharge: "180" },
      enabled: allEnabledSwitches(),
    });
    const reopened = await resumeOrderAction(world, draft.id);
    expect(reopened.thrown).toBeNull();
    expect(reopened.text).toMatch(/عادی:\s*۷۸۰ ستاره/);
    expect(reopened.text).toMatch(/عجله دارم:\s*۹۶۰ ستاره/);
    expect(reopened.text).not.toContain("۸۰۰");
    expect(reopened.text).not.toContain("۹۵۰");
    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "rush",
      draftOrderId: draft.id,
      offerVersion: 3,
    });
  });
});
