import { describe, expect, it } from "vitest";
import {
  AMOUNT_FIELDS,
  DEGREE_PREFIXES,
  FRESH_VERSION_ONE,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  SPEC_09_DEGREES,
  UUID_PATTERN,
  extractEditorValues,
  followRedirect,
  getPricesForm,
  getWithSession,
  header,
  historyRowFor,
  loginSpec09Ticket02World,
  parseHistoryRows,
  persianDigits,
  postPricesRaw,
  stripTags,
  validTicket02Entries,
} from "./spec-09-ticket-02-harness";

describe("spec-09-ticket-02 atomic publication, independent PhD rate and paused intake", () => {
  it("atomically appends all twelve values with Manager, time and form UUID and advances the pointer", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const { form } = await getPricesForm(world, login.rawSessionToken);
    expect(form.formId).toMatch(UUID_PATTERN);

    const amounts = {
      subspecialty_base: "۱۱۰۰",
      clinical_base: "۹۴۰",
      professional_base: "۸۶۰",
      phd_base: "۹۲۰",
      masters_base: "۷۲۰",
      rush_surcharge: "۱۸۰",
      revision_fee: "۱۰۵",
    };
    const enabled = {
      subspecialty: "1",
      clinical: "0",
      professional: "1",
      phd: "0",
      masters: "1",
    };

    const response = await postPricesRaw(
      world,
      validTicket02Entries(form, { amounts, enabled }),
      { cookie },
    );
    expect(response.statusCode).toBe(303);
    expect(header(response, "location")).toContain("saved=2");

    const followed = await followRedirect(
      world.app,
      response,
      login.rawSessionToken,
    );
    expect(followed.statusCode).toBe(200);
    const followedText = stripTags(followed.body ?? "");
    expect(followedText).toContain("نسخهٔ ثبت‌شده: ۲");
    expect(followedText).toContain("نسخهٔ جاری: ۲");

    const followedForm = extractEditorValues(followed.body ?? "");
    for (const field of AMOUNT_FIELDS) {
      expect(followedForm.amounts[field], `form value ${field}`).toBe(
        amounts[field as keyof typeof amounts],
      );
    }
    for (const prefix of DEGREE_PREFIXES) {
      expect(
        followedForm.enabled[prefix].value,
        `form switch ${prefix}`,
      ).toBe(enabled[prefix]);
    }

    const snapshot = world.pricingRepository.snapshot();
    expect(snapshot.versions.size).toBe(2);
    expect(snapshot.currentVersion).toBe(2);
    expect(snapshot.versions.get(1)).toEqual(FRESH_VERSION_ONE);
    const expectedVersion = {
      version: 2,
      subspecialtyBase: 1100,
      clinicalBase: 940,
      professionalBase: 860,
      phdBase: 920,
      mastersBase: 720,
      subspecialtyEnabled: true,
      clinicalEnabled: false,
      professionalEnabled: true,
      phdEnabled: false,
      mastersEnabled: true,
      rushSurcharge: 180,
      revisionFee: 105,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId: form.formId,
    };
    expect(snapshot.versions.get(2)).toEqual(expectedVersion);
    expect(await world.pricing.getCurrent()).toEqual(expectedVersion);
    expect(await world.pricing.getVersion(1)).toEqual(FRESH_VERSION_ONE);
  });

  it("derives the publishing Manager from the session identity rather than the submitted form", async () => {
    const managerChatId = "900777";
    const { world, login, cookie } = await loginSpec09Ticket02World({
      env: { TELEGRAM_MANAGER_CHAT_ID: managerChatId },
    });
    const { form } = await getPricesForm(world, login.rawSessionToken);

    const response = await postPricesRaw(
      world,
      validTicket02Entries(form, { amounts: { phd_base: "۹۰۰" } }),
      { cookie },
    );
    expect(response.statusCode).toBe(303);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 2,
      managerChatId,
      formId: form.formId,
      publishedAt: PRICE_NOW,
    });
  });

  it("changing only PhD and reloading keeps professional study at 800 Stars", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const { form } = await getPricesForm(world, login.rawSessionToken);

    const response = await postPricesRaw(
      world,
      validTicket02Entries(form, { amounts: { phd_base: "۹۰۰" } }),
      { cookie },
    );
    expect(response.statusCode).toBe(303);

    const followed = await followRedirect(
      world.app,
      response,
      login.rawSessionToken,
    );
    expect(followed.statusCode).toBe(200);
    expect(stripTags(followed.body ?? "")).toContain("نسخهٔ جاری: ۲");

    const reloaded = await getPricesForm(world, login.rawSessionToken);
    expect(reloaded.form.amounts.phd_base).toBe(persianDigits(900));
    expect(reloaded.form.amounts.professional_base).toBe(persianDigits(800));
    expect(reloaded.form.amounts.clinical_base).toBe(persianDigits(900));
    expect(reloaded.form.amounts.subspecialty_base).toBe(persianDigits(1000));
    expect(reloaded.form.amounts.masters_base).toBe(persianDigits(700));
    for (const prefix of DEGREE_PREFIXES) {
      expect(reloaded.form.enabled[prefix].value).toBe("1");
    }

    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 2,
      subspecialtyBase: 1000,
      clinicalBase: 900,
      professionalBase: 800,
      phdBase: 900,
      mastersBase: 700,
      rushSurcharge: 150,
      revisionFee: 100,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId: form.formId,
    });

    expect(
      await world.pricing.quoteVersion({
        degree: "professional_doctorate",
        rush: false,
      }),
    ).toEqual({
      version: 2,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    expect(
      await world.pricing.quoteVersion({
        degree: "professional_doctorate",
        rush: true,
      }),
    ).toEqual({
      version: 2,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });

    const rows = parseHistoryRows(reloaded.page.body ?? "");
    expect(rows.map((row) => row.version)).toEqual([2, 1]);
    const row2 = historyRowFor(rows, 2);
    expect(row2.text).toContain("PhD");
    expect(row2.text).toContain(persianDigits(900));
    expect(row2.text).toContain("دکتری حرفه‌ای");
    expect(row2.text).toContain(persianDigits(800));
  });

  it("saves all disabled and shows a prominent pause in the editor on reload", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const { form } = await getPricesForm(world, login.rawSessionToken);
    const disabled = Object.fromEntries(
      DEGREE_PREFIXES.map((prefix) => [prefix, "0"]),
    );

    const response = await postPricesRaw(
      world,
      validTicket02Entries(form, {
        amounts: { phd_base: "۹۰۰" },
        enabled: disabled,
      }),
      { cookie },
    );
    expect(response.statusCode).toBe(303);

    const followed = await followRedirect(
      world.app,
      response,
      login.rawSessionToken,
    );
    expect(followed.statusCode).toBe(200);
    expect(stripTags(followed.body ?? "")).toContain(
      "ثبت سفارش جدید موقتاً متوقف است.",
    );

    const reloaded = await getPricesForm(world, login.rawSessionToken);
    expect(reloaded.page.statusCode).toBe(200);
    for (const prefix of DEGREE_PREFIXES) {
      expect(reloaded.form.enabled[prefix].value).toBe("0");
    }
    expect(reloaded.form.amounts.phd_base).toBe(persianDigits(900));
    expect(stripTags(reloaded.page.body ?? "")).toContain(
      "ثبت سفارش جدید موقتاً متوقف است.",
    );
  });

  it("shows explicit disabled states for all five Degrees in history after saving all disabled", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const { form } = await getPricesForm(world, login.rawSessionToken);
    const disabled = Object.fromEntries(
      DEGREE_PREFIXES.map((prefix) => [prefix, "0"]),
    );

    const response = await postPricesRaw(
      world,
      validTicket02Entries(form, { enabled: disabled }),
      { cookie },
    );
    expect(response.statusCode).toBe(303);

    const page = await getWithSession(
      world.app,
      "/manager/prices",
      login.rawSessionToken,
    );
    expect(page.statusCode).toBe(200);
    const rows = parseHistoryRows(page.body ?? "");
    expect(rows.map((row) => row.version)).toEqual([2, 1]);
    const row2 = historyRowFor(rows, 2);
    expect(row2.text).not.toMatch(/در دسترس نیست|نامشخص|ناموجود/);
    for (const entry of SPEC_09_DEGREES) {
      expect(row2.text).toContain(`${entry.label}: غیرفعال`);
    }
    const row1 = historyRowFor(rows, 1);
    expect(row1.text).not.toContain("غیرفعال");
  });
});
