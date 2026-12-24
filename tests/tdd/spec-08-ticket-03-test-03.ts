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
  loseNextResponseAfterCommit,
  persianDigits,
  postPricesAllowingLostResponse,
  postPricesRaw,
  validPriceEntries,
  versionFieldValues,
  type PriceAmountField,
} from "./spec-08-ticket-03-harness";

const PUBLISHED_A: Record<PriceAmountField, string> = {
  professional_base: "900",
  clinical_base: "960",
  rush_surcharge: "40",
  revision_fee: "125",
};

const RESTORED_INITIAL: Record<PriceAmountField, string> = {
  professional_base: "800",
  clinical_base: "1000",
  rush_surcharge: "150",
  revision_fee: "100",
};

describe("spec-08-ticket-03 uncertain response and restore flow", () => {
  it("commits once when the dashboard response is lost, never retries automatically with a new UUID, and reloads current and history before a restore save appends a publication", async () => {
    const { world, login, cookie } = await loginHistoryWorld();
    const firstPage = await fetchPricePage(world, login.rawSessionToken);
    expect(firstPage.response.statusCode).toBe(200);
    const submittedFormId = firstPage.form!.formId;
    expect(isUuidV4(submittedFormId)).toBe(true);

    loseNextResponseAfterCommit(world);
    const lost = await postPricesAllowingLostResponse(
      world,
      validPriceEntries(firstPage.form!, PUBLISHED_A),
      { cookie },
    );
    expect(
      lost.error || (lost.response && lost.response.statusCode !== 303),
      "the simulated lost response must not silently redirect as a normal save",
    ).toBeTruthy();

    const currentAfterLost = await world.pricing.getCurrent();
    expect(currentAfterLost).toEqual({
      version: 2,
      professionalBase: 900,
      clinicalBase: 960,
      rushSurcharge: 40,
      revisionFee: 125,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId: submittedFormId,
    });
    expect(world.pricingRepository.versions.size).toBe(2);
    expect(await world.pricing.getVersion(1)).toEqual(VERSION_ONE);
    expect(await world.pricing.getVersion(2)).toEqual(currentAfterLost);
    expect(
      world.pricingRepository.events.filter((event: string) =>
        event.startsWith("commitPublication"),
      ),
    ).toEqual(["commitPublication:2"]);
    const publishedFormIds = [...world.pricingRepository.versions.values()]
      .map((row: { formId: string | null }) => row.formId)
      .filter((formId: string | null): formId is string => formId !== null);
    expect(publishedFormIds).toEqual([submittedFormId]);

    const reloadedPages = await collectHistoryPages(world, login.rawSessionToken);
    const reloadedPage = reloadedPages[0];
    expect(reloadedPage.response.statusCode).toBe(200);
    expect(reloadedPages.flatMap((page) => page.versions)).toEqual([2, 1]);
    expect(reloadedPage.body).toContain("نسخهٔ جاری");
    expectFormValues(reloadedPage.form!, PUBLISHED_A);
    const reloadedFormId = reloadedPage.form!.formId;
    expect(isUuidV4(reloadedFormId)).toBe(true);
    expect(reloadedFormId).not.toBe(submittedFormId);
    expect(reloadedPage.form!.csrfToken).toBe(login.csrfToken);
    expect(world.pricingRepository.versions.size).toBe(2);

    const restored = await postPricesRaw(
      world,
      validPriceEntries(reloadedPage.form!, RESTORED_INITIAL),
      { cookie },
    );
    expect(restored.statusCode).toBe(303);

    const currentAfterRestore = await world.pricing.getCurrent();
    expect(currentAfterRestore).toEqual({
      version: 3,
      professionalBase: 800,
      clinicalBase: 1000,
      rushSurcharge: 150,
      revisionFee: 100,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId: reloadedFormId,
    });
    expect(world.pricingRepository.versions.size).toBe(3);
    expect(await world.pricing.getVersion(1)).toEqual(VERSION_ONE);
    expect(await world.pricing.getVersion(2)).toEqual(currentAfterLost);
    expect(await world.pricing.getVersion(3)).toEqual(currentAfterRestore);

    const afterRestorePages = await collectHistoryPages(world, login.rawSessionToken);
    expect(afterRestorePages.flatMap((page) => page.versions)).toEqual([3, 2, 1]);
  });
});

function expectFormValues(
  form: { amounts: Record<PriceAmountField, string> },
  expected: Record<PriceAmountField, string>,
) {
  for (const field of HISTORY_PRICE_FIELDS) {
    expect(form.amounts[field], `form prefill ${field}`).toBe(
      persianDigits(expected[field]),
    );
  }
}
