import { describe, expect, it } from "vitest";
import {
  AMOUNT_FIELDS,
  DEGREE_PREFIXES,
  LEGACY_VERSION_ONE,
  MANAGER_CHAT_ID,
  SPEC_09_DEGREES,
  UNAVAILABLE_PATTERN,
  expectUnavailableNear,
  fetchPricesPage,
  loginSpec09World,
  makeLegacyVersion,
  makeMigratedExpandedVersion,
  persianDigits,
  stripTags,
  uuid,
} from "./spec-09-ticket-01-harness";

function rowFor(
  rows: Array<{ version: number; text: string }>,
  version: number,
) {
  const row = rows.find((entry) => entry.version === version);
  expect(row, `missing history row version ${version}`).toBeTruthy();
  return row!;
}

describe("spec-09-ticket-01 upgraded history distinguishes unavailable legacy fields from paused Degrees", () => {
  it("pages by version without changing current editor defaults and shows missing legacy fields as unavailable, never zero or disabled", async () => {
    const legacy = makeLegacyVersion(1, {
      professionalBase: 800,
      clinicalBase: 1000,
      rushSurcharge: 150,
      revisionFee: 100,
      managerChatId: null,
      formId: null,
    });
    const migrated = makeMigratedExpandedVersion(legacy, 2, {
      publishedAt: new Date("2026-03-01T10:00:00.000Z"),
      managerChatId: null,
      formId: null,
    });
    const paused = {
      ...migrated,
      version: 3,
      professionalBase: 820,
      revisionFee: 125,
      phdEnabled: false,
      publishedAt: new Date("2026-04-01T10:00:00.000Z"),
      managerChatId: MANAGER_CHAT_ID,
      formId: uuid(9003),
    };

    const { world, login } = await loginSpec09World({
      rows: [legacy, migrated, paused],
      currentVersion: 3,
    });
    const page = await fetchPricesPage(world, login.rawSessionToken);

    expect(page.response.statusCode).toBe(200);
    expect(page.versions).toEqual([3, 2, 1]);

    const legacyRow = rowFor(page.rows, 1);
    expect(legacyRow.text).toContain("راه‌اندازی اولیه");
    for (const [label, amount] of [
      ["دکتری حرفه‌ای", 800],
      ["دکتری تخصصی بالینی", 1000],
      ["هزینهٔ اضافی سفارش فوری", 150],
      ["هزینهٔ بازنگری", 100],
    ] as const) {
      expect(legacyRow.text).toContain(label);
      expect(legacyRow.text).toContain(persianDigits(amount));
    }

    for (const entry of SPEC_09_DEGREES) {
      if (
        entry.prefix === "clinical" ||
        entry.prefix === "professional"
      ) {
        continue;
      }
      expect(legacyRow.text).toContain(entry.label);
      expectUnavailableNear(legacyRow.text, entry.label);
    }
    const unavailableMarkers = legacyRow.text.match(
      /(در دسترس نیست|نامشخص|ناموجود)/g,
    );
    expect(
      unavailableMarkers?.length ?? 0,
      "missing legacy bases and switches must each be shown unavailable",
    ).toBeGreaterThanOrEqual(8);

    expect(
      legacyRow.text,
      "missing legacy fields must never be shown as zero",
    ).not.toMatch(/۰\s*ستاره/);
    expect(
      legacyRow.text,
      "missing legacy switches must never be shown as disabled",
    ).not.toContain("غیرفعال");
    expect(legacyRow.text).toContain("دکتری تخصصی بالینی");
    expect(legacyRow.text).toContain(persianDigits(1000));

    const migratedRow = rowFor(page.rows, 2);
    expect(migratedRow.text).toContain("راه‌اندازی اولیه");
    expect(migratedRow.text).not.toMatch(UNAVAILABLE_PATTERN);
    expect(migratedRow.text).not.toContain("غیرفعال");
    for (const entry of SPEC_09_DEGREES) {
      expect(migratedRow.text).toContain(entry.label);
    }
    for (const [label, amount] of [
      ["دکتری فوق تخصصی بالینی", migrated.subspecialtyBase],
      ["دکتری تخصصی بالینی", migrated.clinicalBase],
      ["دکتری حرفه‌ای", migrated.professionalBase],
      ["PhD", migrated.phdBase],
      ["کارشناسی ارشد", migrated.mastersBase],
      ["هزینهٔ اضافی سفارش فوری", migrated.rushSurcharge],
      ["هزینهٔ بازنگری", migrated.revisionFee],
    ] as const) {
      expect(migratedRow.text).toContain(label);
      expect(migratedRow.text).toContain(persianDigits(amount));
    }

    const pausedRow = rowFor(page.rows, 3);
    expect(pausedRow.text).toContain("PhD");
    expect(pausedRow.text).toContain("غیرفعال");
    expect(pausedRow.text).not.toMatch(UNAVAILABLE_PATTERN);

    // The editor stays on the current expanded list even when paging to old history.
    const form = page.form!;
    const currentAmounts: Record<(typeof AMOUNT_FIELDS)[number], number> = {
      subspecialty_base: paused.subspecialtyBase,
      clinical_base: paused.clinicalBase,
      professional_base: paused.professionalBase,
      phd_base: paused.phdBase,
      masters_base: paused.mastersBase,
      rush_surcharge: paused.rushSurcharge,
      revision_fee: paused.revisionFee,
    };
    for (const field of AMOUNT_FIELDS) {
      expect(form.amounts[field], `editor prefill ${field}`).toBe(
        persianDigits(currentAmounts[field]),
      );
    }
    for (const prefix of DEGREE_PREFIXES) {
      const expected = prefix === "phd" ? "0" : "1";
      expect(
        form.enabled[prefix].value,
        `editor availability default for ${prefix}`,
      ).toBe(expected);
    }

    const olderPage = await fetchPricesPage(
      world,
      login.rawSessionToken,
      "/manager/prices?before=2",
    );
    expect(olderPage.response.statusCode).toBe(200);
    expect(olderPage.versions).toEqual([1]);
    expect(olderPage.form).toBeTruthy();
    expect(olderPage.form!.formId).not.toBe(form.formId);
    for (const field of AMOUNT_FIELDS) {
      expect(
        olderPage.form!.amounts[field],
        `old history page must not change editor default ${field}`,
      ).toBe(persianDigits(currentAmounts[field]));
    }
    for (const prefix of DEGREE_PREFIXES) {
      expect(
        olderPage.form!.enabled[prefix].value,
        `old history page must not change availability default ${prefix}`,
      ).toBe(prefix === "phd" ? "0" : "1");
    }

    expect(await world.pricing.getVersion(1)).toEqual(LEGACY_VERSION_ONE);
    expect(stripTags(page.body)).toContain("تاریخچهٔ قیمت‌ها");
  });
});
