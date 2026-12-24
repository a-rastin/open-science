import { describe, expect, it } from "vitest";
import {
  HISTORY_PRICE_FIELDS,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  VERSION_ONE,
  collectHistoryPages,
  fetchPricePage,
  isUuidV4,
  loginHistoryWorld,
  postPricesRaw,
  publicationFixture,
  validPriceEntries,
  versionFieldValues,
} from "./spec-08-ticket-03-harness";

describe("spec-08-ticket-03 restoring historical amounts", () => {
  it("re-entering historical amounts on a fresh form appends a new publication and leaves every earlier version unchanged through Pricing", async () => {
    const { world, login, cookie } = await loginHistoryWorld();
    const seeded = [
      publicationFixture(2, {
        professionalBase: 420,
        clinicalBase: 520,
        rushSurcharge: 40,
        revisionFee: 125,
        formId: "00000000-0000-4000-8000-000000000902",
      }),
      publicationFixture(3, {
        professionalBase: 640,
        clinicalBase: 740,
        rushSurcharge: 60,
        revisionFee: 145,
        formId: "00000000-0000-4000-8000-000000000903",
      }),
      publicationFixture(4, {
        professionalBase: 860,
        clinicalBase: 960,
        rushSurcharge: 80,
        revisionFee: 165,
        formId: "00000000-0000-4000-8000-000000000904",
      }),
    ];
    for (const row of seeded) world.pricingRepository.seedVersion(row);
    world.pricingRepository.setCurrent(4);

    const before = new Map<number, unknown>();
    for (let version = 1; version <= 4; version += 1) {
      before.set(version, await world.pricing.getVersion(version));
    }

    const page = await fetchPricePage(world, login.rawSessionToken);
    expect(page.response.statusCode).toBe(200);
    expect(page.form).toBeTruthy();
    const formId = page.form!.formId;
    expect(isUuidV4(formId)).toBe(true);
    const historicalAmounts = versionFieldValues(seeded[0]);
    for (const field of HISTORY_PRICE_FIELDS) {
      expect(page.form!.amounts[field]).not.toBe(historicalAmounts[field]);
    }

    const saved = await postPricesRaw(
      world,
      validPriceEntries(page.form!, historicalAmounts),
      { cookie },
    );
    expect(saved.statusCode).toBe(303);

    const current = await world.pricing.getCurrent();
    expect(current).toEqual({
      version: 5,
      professionalBase: 420,
      clinicalBase: 520,
      rushSurcharge: 40,
      revisionFee: 125,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId,
    });
    expect(world.pricingRepository.versions.size).toBe(5);
    for (let version = 1; version <= 4; version += 1) {
      expect(
        await world.pricing.getVersion(version),
        `earlier version ${version} must stay unchanged`,
      ).toEqual(before.get(version));
    }
    expect(await world.pricing.getVersion(1)).toEqual(VERSION_ONE);
    expect(await world.pricing.getVersion(5)).toEqual(current);

    const pages = await collectHistoryPages(world, login.rawSessionToken);
    expect(pages.flatMap((entry) => entry.versions)).toEqual([5, 4, 3, 2, 1]);
    const newestRow = pages[0].rows.find((row) => row.version === 5);
    expect(newestRow, "restored publication should appear first in history").toBeTruthy();
    expect(newestRow!.text).toContain("نسخهٔ ۵");
    for (const field of HISTORY_PRICE_FIELDS) {
      expect(newestRow!.text).toContain(historicalAmounts[field]);
    }
  });
});
