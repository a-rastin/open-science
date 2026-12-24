import { describe, expect, it } from "vitest";
import {
  AMOUNT_FIELDS,
  MANAGER_CHAT_ID,
  SPEC_09_DEGREES,
  fetchPricesPage,
  loginSpec09World,
  makeLegacyVersion,
  makeMigratedExpandedVersion,
  persianDigits,
  uuid,
  type LegacyPriceVersionRow,
} from "./spec-09-ticket-01-harness";

describe("spec-09-ticket-01 migration rows preserve two-Degree history and runtime never seeds", () => {
  it("preserves current two-Degree bases, surcharge and fee while showing the three added bases and all five enabled in the migration row", async () => {
    const legacy: LegacyPriceVersionRow = makeLegacyVersion(1, {
      professionalBase: 820,
      clinicalBase: 1040,
      rushSurcharge: 180,
      revisionFee: 125,
      publishedAt: new Date("2026-02-20T10:00:00.000Z"),
      managerChatId: MANAGER_CHAT_ID,
      formId: uuid(8101),
    });
    const migrated = makeMigratedExpandedVersion(legacy, 2, {
      publishedAt: new Date("2026-05-01T08:00:00.000Z"),
      managerChatId: null,
      formId: null,
    });

    const { world, login } = await loginSpec09World({
      rows: [legacy, migrated],
      currentVersion: 2,
    });
    const page = await fetchPricesPage(world, login.rawSessionToken);
    expect(page.response.statusCode).toBe(200);
    expect(page.versions).toEqual([2, 1]);

    const migrationRow = page.rows.find((row) => row.version === 2)!;
    expect(migrationRow).toBeTruthy();
    expect(migrationRow.text).toContain("راه‌اندازی اولیه");
    expect(migrationRow.text).not.toContain("غیرفعال");
    expect(migrationRow.text).not.toMatch(/در دسترس نیست|نامشخص|ناموجود/);

    expect(migrationRow.text).toContain(persianDigits(820));
    expect(migrationRow.text).toContain(persianDigits(1040));
    expect(migrationRow.text).toContain(persianDigits(180));
    expect(migrationRow.text).toContain(persianDigits(125));
    expect(migrationRow.text).toContain("دکتری حرفه‌ای");
    expect(migrationRow.text).toContain("دکتری تخصصی بالینی");

    const addedDefaults = new Map([
      ["دکتری فوق تخصصی بالینی", 1000],
      ["PhD", 800],
      ["کارشناسی ارشد", 700],
    ]);
    for (const entry of SPEC_09_DEGREES) {
      expect(migrationRow.text).toContain(entry.label);
      if (addedDefaults.has(entry.label)) {
        expect(migrationRow.text).toContain(
          persianDigits(addedDefaults.get(entry.label)!),
        );
      }
    }

    const form = page.form!;
    const expectedForm: Record<(typeof AMOUNT_FIELDS)[number], number> = {
      subspecialty_base: 1000,
      clinical_base: 1040,
      professional_base: 820,
      phd_base: 800,
      masters_base: 700,
      rush_surcharge: 180,
      revision_fee: 125,
    };
    for (const field of AMOUNT_FIELDS) {
      expect(form.amounts[field]).toBe(persianDigits(expectedForm[field]));
    }

    // The original two-Degree row remains unchanged and frozen references to it stay readable.
    expect(await world.pricing.getVersion(1)).toEqual(legacy);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 2,
      professionalBase: 820,
      clinicalBase: 1040,
      subspecialtyBase: 1000,
      phdBase: 800,
      mastersBase: 700,
      rushSurcharge: 180,
      revisionFee: 125,
      managerChatId: null,
      formId: null,
    });
  });

  it("never seeds version 1 at runtime when the current pointer is absent", async () => {
    const { world, login } = await loginSpec09World({
      rows: [],
      currentVersion: null,
    });
    const page = await fetchPricesPage(world, login.rawSessionToken);
    expect(page.response.statusCode).toBe(409);
    expect(page.body).toContain("قیمت‌ها در دسترس نیستند.");
    expect(page.body).not.toContain('name="form_id"');
    expect(world.pricingRepository.versions.size).toBe(0);
    expect(world.pricingRepository.currentVersion).toBeNull();
  });
});
