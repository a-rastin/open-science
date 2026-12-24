import { describe, expect, it } from "vitest";
import {
  DEGREE_PREFIXES,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  extractEditorValues,
  followRedirect,
  getPricesForm,
  historyRowFor,
  loginSpec09Ticket03World,
  mixedDigits,
  parseHistoryRows,
  persianDigits,
  postPricesRaw,
  stripTags,
  toAsciiDigits,
  validTicket02Entries,
} from "./spec-09-ticket-03-harness";

describe("spec-09-ticket-03 replaying a publication after a later pause", () => {
  it("returns A's original version for equivalent digit scripts without appending or moving the pointer from B's full pause", async () => {
    const { world, login, cookie } = await loginSpec09Ticket03World();
    const { form: formA } = await getPricesForm(world, login.rawSessionToken);
    const { form: formB } = await getPricesForm(world, login.rawSessionToken);

    const amountsA = {
      subspecialty_base: "1100",
      clinical_base: "940",
      professional_base: "860",
      phd_base: "920",
      masters_base: "720",
      rush_surcharge: "180",
      revision_fee: "105",
    };
    const enabledA = {
      subspecialty: "1",
      clinical: "0",
      professional: "1",
      phd: "1",
      masters: "0",
    };

    const saveA = await postPricesRaw(
      world,
      validTicket02Entries(formA, { amounts: amountsA, enabled: enabledA }),
      { cookie },
    );
    expect(saveA.statusCode).toBe(303);
    expect(saveA.headers.location).toContain("saved=2");

    const versionTwo = world.pricingRepository.snapshot().versions.get(2);
    expect(versionTwo).toMatchObject({
      version: 2,
      subspecialtyBase: 1100,
      clinicalBase: 940,
      professionalBase: 860,
      phdBase: 920,
      mastersBase: 720,
      subspecialtyEnabled: true,
      clinicalEnabled: false,
      professionalEnabled: true,
      phdEnabled: true,
      mastersEnabled: false,
      rushSurcharge: 180,
      revisionFee: 105,
      managerChatId: MANAGER_CHAT_ID,
      formId: formA.formId,
      publishedAt: PRICE_NOW,
    });

    const amountsB = {
      subspecialty_base: "1200",
      clinical_base: "980",
      professional_base: "880",
      phd_base: "900",
      masters_base: "760",
      rush_surcharge: "200",
      revision_fee: "110",
    };
    const disabled = Object.fromEntries(
      DEGREE_PREFIXES.map((prefix) => [prefix, "0"]),
    );
    const saveB = await postPricesRaw(
      world,
      validTicket02Entries(formB, { amounts: amountsB, enabled: disabled }),
      { cookie },
    );
    expect(saveB.statusCode).toBe(303);
    expect(saveB.headers.location).toContain("saved=3");

    const beforeReplay = world.pricingRepository.snapshot();
    expect(beforeReplay.versions.size).toBe(3);
    expect(beforeReplay.currentVersion).toBe(3);

    const replayAmounts = Object.fromEntries(
      Object.entries(amountsA).map(([field, value]) => [
        field,
        mixedDigits(toAsciiDigits(value)),
      ]),
    );
    const replayA = await postPricesRaw(
      world,
      validTicket02Entries(formA, {
        amounts: replayAmounts as typeof amountsA,
        enabled: enabledA,
      }),
      { cookie },
    );

    expect(replayA.statusCode).toBe(303);
    expect(replayA.headers.location).toContain("saved=2");
    expect(world.pricingRepository.snapshot()).toEqual(beforeReplay);
    expect(world.pricingRepository.currentVersion).toBe(3);
    expect(world.pricingRepository.versions.get(2)).toEqual(versionTwo);

    const followed = await followRedirect(
      world.app,
      replayA,
      login.rawSessionToken,
    );
    expect(followed.statusCode).toBe(200);
    const followedText = stripTags(followed.body ?? "");
    expect(followedText).toMatch(/نسخهٔ ثبت‌شده: ۲/);
    expect(followedText).toMatch(/نسخهٔ جاری: ۳/);
    expect(followedText).toContain("ثبت سفارش جدید موقتاً متوقف است.");

    const followedForm = extractEditorValues(followed.body ?? "");
    for (const prefix of DEGREE_PREFIXES) {
      expect(followedForm.enabled[prefix].value).toBe("0");
    }
    expect(followedForm.amounts.phd_base).toBe(persianDigits(900));
    expect(followedForm.amounts.revision_fee).toBe(persianDigits(110));

    const rows = parseHistoryRows(followed.body ?? "");
    expect(rows.map((row) => row.version)).toEqual([3, 2, 1]);
    const rowTwo = historyRowFor(rows, 2);
    expect(rowTwo.text).toContain(persianDigits(920));
    expect(rowTwo.text).toContain(persianDigits(180));
    const rowThree = historyRowFor(rows, 3);
    expect(rowThree.text).toContain(persianDigits(900));
    expect(rowThree.text).toContain("PhD: غیرفعال");
  });
});
