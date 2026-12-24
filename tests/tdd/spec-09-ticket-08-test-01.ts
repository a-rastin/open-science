import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repositoryMigrationFiles } from "./spec-07-ticket-05-harness";
import {
  LEGACY_MAJOR_MAPPINGS,
  completeDraft,
  loginSpec09Ticket08World,
  makeDraft,
  makeQuotedDraft,
  runIntakeUpgrade,
  uuid,
  withoutUpdatedAt,
} from "./spec-09-ticket-08-harness";

const MIGRATIONS_DIR = join(process.cwd(), "src", "db", "migrations");

function readMigration(file: string): string {
  return readFileSync(join(MIGRATIONS_DIR, file), "utf8");
}

describe("spec-09-ticket-08 forward conversion", () => {
  it("maps every legacy Major code while preserving missing answers, saved Degrees and unrelated details", async () => {
    const { world } = await loginSpec09Ticket08World();
    const seeded: Array<{ id: string; before: any; expectedMajor: string }> = [];

    let id = 8101;
    for (const mapping of LEGACY_MAJOR_MAPPINGS) {
      const degree =
        mapping.code === "internal_medicine" ||
        mapping.code === "general_surgery"
          ? "clinical_specialty_doctorate"
          : "professional_doctorate";
      const order = completeDraft({
        id: uuid(id++),
        degree,
        major: mapping.code,
      });
      world.ordersRepository.seed(order);
      seeded.push({
        id: order.id,
        before: structuredClone(order),
        expectedMajor: mapping.label,
      });
    }

    const missing = makeDraft({
      id: uuid(id++),
      state: "draft",
      university: null,
      degree: null,
      major: null,
      title: null,
    });
    world.ordersRepository.seed(missing);

    const alreadyPersian = completeDraft({
      id: uuid(id++),
      degree: "phd",
      major: "مهندسی برق",
    });
    world.ordersRepository.seed(alreadyPersian);

    const quotedLegacy = makeQuotedDraft({
      id: uuid(id++),
      degree: "professional_doctorate",
      major: "medicine",
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    world.ordersRepository.seed(quotedLegacy);

    await runIntakeUpgrade(world);

    for (const entry of seeded) {
      const after = await world.orders.get(entry.id);
      expect(after).toMatchObject({ major: entry.expectedMajor });
      expect(withoutUpdatedAt(after)).toEqual(
        withoutUpdatedAt({ ...entry.before, major: entry.expectedMajor }),
      );
    }

    await expect(world.orders.get(missing.id)).resolves.toEqual(
      expect.objectContaining({
        university: null,
        degree: null,
        major: null,
        title: null,
      }),
    );
    await expect(world.orders.get(alreadyPersian.id)).resolves.toMatchObject({
      degree: "phd",
      major: "مهندسی برق",
      university: alreadyPersian.university,
      title: alreadyPersian.title,
    });
    await expect(world.orders.get(quotedLegacy.id)).resolves.toMatchObject({
      major: "پزشکی",
      degree: "professional_doctorate",
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    expect(world.paymentsRepository.invoicesForOrder(quotedLegacy.id)).toEqual(
      [],
    );
    expect(world.scheduler.jobs).toEqual([]);
  });

  it("ships a forward migration after 0005 that maps legacy codes and keeps trimmed text validation without deleting Orders", () => {
    const files = repositoryMigrationFiles();
    expect(files).toContain("0005_conversation_offer_degree.sql");
    const later = files.filter(
      (file) => file > "0005_conversation_offer_degree.sql",
    );
    expect(
      later.length,
      "expected a forward-only intake conversion migration after 0005",
    ).toBeGreaterThan(0);
    const conversionSql = later.map(readMigration).join("\n");
    const allSql = files.map(readMigration).join("\n");

    for (const mapping of LEGACY_MAJOR_MAPPINGS) {
      expect(
        conversionSql,
        "conversion migration must name legacy code " + mapping.code,
      ).toContain(mapping.code);
      expect(
        conversionSql,
        "conversion migration must map " + mapping.code + " to " + mapping.label,
      ).toContain(mapping.label);
    }
    expect(conversionSql).toMatch(/UPDATE\s+orders/i);
    expect(conversionSql).toMatch(/\bmajor\b/i);
    expect(conversionSql).toMatch(/WHERE[\s\S]{0,240}\bmajor\b/i);
    expect(
      conversionSql,
      "conversion must preserve missing answers and unrelated details",
    ).not.toMatch(
      /\b(?:total_stars|deposit_stars|final_payment_stars|quote_version|degree|university|title)\s*=/i,
    );
    expect(
      conversionSql,
      "conversion must never erase Orders to pass later checks",
    ).not.toMatch(/DELETE\s+FROM\s+orders|TRUNCATE\s+orders/i);

    expect(allSql).toMatch(/btrim\(\s*major\s*\)/i);
    expect(allSql).toMatch(
      /char_length\(\s*major\s*\)\s*(?:BETWEEN\s+1\s+AND\s+200|>=\s*1)/i,
    );
    expect(allSql).toContain("orders_major_free_text_check");
  });
});
