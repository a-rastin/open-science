import { describe, expect, it } from "vitest";
import {
  HISTORY_PRICE_FIELDS,
  HISTORY_PRICE_LABELS,
  MANAGER_CHAT_ID,
  VERSION_ONE,
  collectHistoryPages,
  fetchPricePage,
  isUuidV4,
  loginHistoryWorld,
  persianDigits,
  publicationFixture,
  versionFieldValues,
  type PriceVersionRow,
} from "./spec-08-ticket-03-harness";

const VERSION_TWO = publicationFixture(2, {
  professionalBase: 420,
  clinicalBase: 520,
  rushSurcharge: 40,
  revisionFee: 125,
  publishedAt: new Date("2026-04-15T20:30:00.000Z"),
  formId: "00000000-0000-4000-8000-000000000802",
});

const VERSION_THREE = publicationFixture(3, {
  professionalBase: 640,
  clinicalBase: 740,
  rushSurcharge: 60,
  revisionFee: 145,
  publishedAt: new Date("2026-04-17T10:00:00.000Z"),
  formId: "00000000-0000-4000-8000-000000000803",
});

function seedThreePublications(world: { pricingRepository: any }) {
  world.pricingRepository.seedVersion(VERSION_TWO);
  world.pricingRepository.seedVersion(VERSION_THREE);
  world.pricingRepository.setCurrent(3);
}

function expectRowShowsPublication(row: { text: string; raw: string }, publication: PriceVersionRow) {
  expect(row.text).toContain(`نسخهٔ ${persianDigits(publication.version)}`);
  for (const field of HISTORY_PRICE_FIELDS) {
    expect(row.text, `missing label ${field}`).toContain(HISTORY_PRICE_LABELS[field]);
  }
  const amounts = versionFieldValues(publication);
  for (const field of HISTORY_PRICE_FIELDS) {
    expect(row.text, `missing amount for ${field}`).toContain(amounts[field]);
  }
  if (publication.managerChatId === null) {
    expect(row.text).toContain("راه‌اندازی اولیه");
  } else {
    expect(row.text).not.toContain("راه‌اندازی اولیه");
    expect(
      row.text.includes(publication.managerChatId) ||
        row.text.includes(persianDigits(publication.managerChatId)),
    ).toBe(true);
  }
}

describe("spec-08-ticket-03 price publication history rendering", () => {
  it("shows prior publications below the current editor newest first with version, all four amounts, publisher or initial setup, and Jalali Tehran dates in Persian digits", async () => {
    const { world, login } = await loginHistoryWorld();
    seedThreePublications(world);

    const pages = await collectHistoryPages(world, login.rawSessionToken);
    const first = pages[0];
    expect(first.response.statusCode).toBe(200);

    const rows = pages.flatMap((page) => page.rows);
    expect(rows.map((row) => row.version)).toEqual([3, 2, 1]);

    const rowsByVersion = new Map(rows.map((row) => [row.version, row]));
    const expectedDates = new Map<number, string>([
      [1, "۱۴۰۴/۱۰/۲۵"],
      [2, "۱۴۰۵/۰۱/۲۷"],
      [3, "۱۴۰۵/۰۱/۲۸"],
    ]);
    const publications = [VERSION_THREE, VERSION_TWO, VERSION_ONE];
    for (const publication of publications) {
      const row = rowsByVersion.get(publication.version);
      expect(row, `missing history row for version ${publication.version}`).toBeTruthy();
      expectRowShowsPublication(row!, publication);
      const expectedDate = expectedDates.get(publication.version)!;
      expect(row!.text).toContain(expectedDate);
    }

    // Version 2 is late UTC on 15 April, already 27 Farvardin in Tehran.
    expect(rowsByVersion.get(2)!.text).not.toContain("۱۴۰۵/۰۱/۲۶");
    // No ASCII digits in the rendered version/amount/date history row text.
    for (const row of rows) {
      expect(row.text).not.toMatch(/[0-9]/);
    }

    const historyOffset = first.body.indexOf("تاریخچهٔ قیمت‌ها");
    const formCloseOffset = first.body.indexOf("</form>");
    expect(historyOffset).toBeGreaterThan(-1);
    expect(formCloseOffset).toBeGreaterThan(-1);
    expect(historyOffset).toBeGreaterThan(formCloseOffset);

    const form = first.form!;
    expect(form.formId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(form.formId).not.toBe(form.csrfToken);
    const currentValues = versionFieldValues(VERSION_THREE);
    for (const field of HISTORY_PRICE_FIELDS) {
      expect(form.amounts[field], `current prefill ${field}`).toBe(
        currentValues[field],
      );
    }
    expect(isUuidV4(form.formId)).toBe(true);
    expect(form.amounts.professional_base).not.toBe(
      persianDigits(VERSION_ONE.professionalBase),
    );
  });

  it("keeps the editor prefilled with the current list and supplies a fresh form UUID on every history page", async () => {
    const { world, login } = await loginHistoryWorld();
    seedThreePublications(world);

    const first = await fetchPricePage(world, login.rawSessionToken);
    const second = await fetchPricePage(world, login.rawSessionToken);
    expect(first.response.statusCode).toBe(200);
    expect(second.response.statusCode).toBe(200);

    expect(first.form!.formId).not.toBe(second.form!.formId);
    for (const page of [first, second]) {
      const form = page.form!;
      expect(isUuidV4(form.formId)).toBe(true);
      expect(form.csrfToken).toBe(login.csrfToken);
      const currentValues = versionFieldValues(VERSION_THREE);
      for (const field of HISTORY_PRICE_FIELDS) {
        expect(form.amounts[field]).toBe(currentValues[field]);
      }
    }
  });
});
