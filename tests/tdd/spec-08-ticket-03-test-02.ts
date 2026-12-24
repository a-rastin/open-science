import { describe, expect, it } from "vitest";
import {
  HISTORY_PRICE_FIELDS,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  fetchPricePage,
  isUuidV4,
  loginHistoryWorld,
  postPricesRaw,
  seedPublications,
  validPriceEntries,
  versionFieldValues,
  type PriceAmountField,
  type PricePage,
} from "./spec-08-ticket-03-harness";

const HISTORY_COUNT = 25;

const PUBLISHED_AFTER_PAGE_ONE: Record<PriceAmountField, string> = {
  professional_base: "222",
  clinical_base: "332",
  rush_surcharge: "22",
  revision_fee: "111",
};

function expectDescendingWithoutDuplicates(versions: number[]) {
  expect(versions).toEqual([...versions].sort((left, right) => right - left));
  expect(new Set(versions).size).toBe(versions.length);
}

function expectFormPrefillsCurrent(
  page: PricePage,
  current: {
    professionalBase: number;
    clinicalBase: number;
    rushSurcharge: number;
    revisionFee: number;
  },
) {
  const form = page.form!;
  expect(form).toBeTruthy();
  expect(isUuidV4(form.formId)).toBe(true);
  expect(form.formId).not.toBe(form.csrfToken);
  const expected = versionFieldValues({
    version: 0,
    ...current,
    publishedAt: PRICE_NOW,
    managerChatId: MANAGER_CHAT_ID,
    formId: null,
  });
  for (const field of HISTORY_PRICE_FIELDS) {
    expect(form.amounts[field], `prefill ${field}`).toBe(expected[field]);
  }
}

describe("spec-08-ticket-03 price history pagination", () => {
  it("pages with exclusive before equal to the last displayed version, and a save between pages neither repeats nor skips older rows", async () => {
    const { world, login, cookie } = await loginHistoryWorld();
    seedPublications(world, HISTORY_COUNT);

    const pageOne = await fetchPricePage(world, login.rawSessionToken);
    expect(pageOne.response.statusCode).toBe(200);
    const pageOneVersions = pageOne.versions;
    expectDescendingWithoutDuplicates(pageOneVersions);
    expect(pageOneVersions.length).toBeGreaterThan(0);
    expect(pageOneVersions.length).toBeLessThan(HISTORY_COUNT);
    expect(pageOneVersions[0]).toBe(HISTORY_COUNT);

    const lastDisplayedOnPageOne = pageOneVersions.at(-1)!;
    const firstCursor = pageOne.cursors.find(
      (cursor) => cursor.before === lastDisplayedOnPageOne,
    );
    expect(
      firstCursor,
      `expected an older-history link with exclusive before=${lastDisplayedOnPageOne}`,
    ).toBeTruthy();

    const beforeSaveCurrent = await world.pricing.getCurrent();
    expect(beforeSaveCurrent).toMatchObject({ version: HISTORY_COUNT });
    expectFormPrefillsCurrent(pageOne, beforeSaveCurrent!);
    const pageOneFormId = pageOne.form!.formId;

    const save = await postPricesRaw(
      world,
      validPriceEntries(pageOne.form!, PUBLISHED_AFTER_PAGE_ONE),
      { cookie },
    );
    expect(save.statusCode).toBe(303);
    const currentAfterSave = await world.pricing.getCurrent();
    expect(currentAfterSave).toMatchObject({
      version: HISTORY_COUNT + 1,
      professionalBase: 222,
      clinicalBase: 332,
      rushSurcharge: 22,
      revisionFee: 111,
      formId: pageOneFormId,
    });

    const pageTwo = await fetchPricePage(
      world,
      login.rawSessionToken,
      firstCursor!.url,
    );
    expect(pageTwo.response.statusCode).toBe(200);
    const pageTwoVersions = pageTwo.versions;
    expectDescendingWithoutDuplicates(pageTwoVersions);
    expect(pageTwoVersions.length).toBeGreaterThan(0);
    expect(pageTwoVersions.every((version) => version < lastDisplayedOnPageOne)).toBe(true);
    expect(pageTwoVersions).not.toContain(lastDisplayedOnPageOne);
    expect(pageTwoVersions[0]).toBe(lastDisplayedOnPageOne - 1);
    expect(pageTwoVersions.every((version) => !pageOneVersions.includes(version))).toBe(true);
    expectFormPrefillsCurrent(pageTwo, currentAfterSave!);
    expect(pageTwo.form!.formId).not.toBe(pageOneFormId);

    const seenFormIds = new Set<string>([pageOneFormId, pageTwo.form!.formId]);
    const olderVersions: number[] = [...pageTwoVersions];
    let page = pageTwo;
    let pageCount = 2;
    while (true) {
      const lastDisplayed = page.versions.at(-1);
      if (lastDisplayed === undefined) break;
      const cursor = page.cursors.find((entry) => entry.before === lastDisplayed);
      if (!cursor) break;
      expect(cursor.before).toBe(lastDisplayed);
      const next = await fetchPricePage(world, login.rawSessionToken, cursor.url);
      expect(next.response.statusCode).toBe(200);
      expectDescendingWithoutDuplicates(next.versions);
      expect(next.versions.length).toBeGreaterThan(0);
      expect(next.versions.every((version) => version < lastDisplayed)).toBe(true);
      expect(next.versions.every((version) => !olderVersions.includes(version))).toBe(true);
      expect(next.versions.every((version) => !pageOneVersions.includes(version))).toBe(true);
      expectFormPrefillsCurrent(next, currentAfterSave!);
      expect(seenFormIds.has(next.form!.formId)).toBe(false);
      seenFormIds.add(next.form!.formId);
      olderVersions.push(...next.versions);
      page = next;
      pageCount += 1;
      expect(pageCount).toBeLessThan(100);
    }

    expect(page.cursors).toEqual([]);
    expect([...pageOneVersions, ...olderVersions]).toEqual(
      Array.from({ length: HISTORY_COUNT }, (_, index) => HISTORY_COUNT - index),
    );
    expect(seenFormIds.size).toBe(pageCount);
  });

  it("does not display older rows when before equals the oldest displayed version and still prefills current prices", async () => {
    const { world, login } = await loginHistoryWorld();
    seedPublications(world, 6);
    const current = (await world.pricing.getCurrent())!;

    const page = await fetchPricePage(
      world,
      login.rawSessionToken,
      "/manager/prices?before=1",
    );
    expect(page.response.statusCode).toBe(200);
    expect(page.versions).toEqual([]);
    expect(page.cursors).toEqual([]);
    expectFormPrefillsCurrent(page, current);
  });
});
