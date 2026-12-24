import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FakeMigrationTarget,
  loadMigrationCommand,
  repositoryMigrationFiles,
  ticketEnv,
} from "./spec-07-ticket-05-harness";
import {
  DEGREE_PREFIXES,
  SPEC_09_DEGREES,
} from "./spec-09-ticket-01-harness";

const MIGRATIONS_DIR = join(process.cwd(), "src", "db", "migrations");

function readMigration(file: string): string {
  return readFileSync(join(MIGRATIONS_DIR, file), "utf8");
}

describe("spec-09-ticket-01 expanded pricing migration contract", () => {
  it("adds forward migration after 0002 with named five-Degree columns, pointer-lock append, expanded shape checks and preserved legacy verification", () => {
    const files = repositoryMigrationFiles();
    expect(files).toContain("0002_price_versions.sql");

    const later = files.filter((file) => file > "0002_price_versions.sql");
    expect(
      later.length,
      "expected a forward-only migration after 0002 that expands two-Degree history",
    ).toBeGreaterThan(0);

    const expansionSql = later.map(readMigration).join("\n");
    const allSql = files.map(readMigration).join("\n");

    for (const prefix of DEGREE_PREFIXES) {
      expect(
        expansionSql,
        `migration must define immutable named column ${prefix}_base`,
      ).toMatch(new RegExp(`\\b${prefix}_base\\b`));
      expect(
        expansionSql,
        `migration must define immutable named column ${prefix}_enabled`,
      ).toMatch(new RegExp(`\\b${prefix}_enabled\\b`));
    }

    expect(expansionSql).not.toMatch(
      /DROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?(?:professional_base|clinical_base|rush_surcharge|revision_fee)\b/i,
    );
    expect(expansionSql).not.toMatch(/DELETE\s+FROM\s+price_versions/i);
    expect(expansionSql).not.toMatch(
      /UPDATE\s+price_versions\s+SET[\s\S]{0,200}\b(?:professional_base|clinical_base|rush_surcharge|revision_fee)\b/i,
    );

    expect(
      expansionSql,
      "migration must lock the singleton price pointer before appending",
    ).toMatch(/FOR\s+UPDATE/i);
    expect(
      expansionSql,
      "migration must append one expanded publication instead of rewriting two-Degree rows",
    ).toMatch(/INSERT\s+INTO\s+price_versions/i);
    expect(
      expansionSql,
      "migration publication rows must carry no Manager or form UUID",
    ).toMatch(/manager_chat_id/i);
    expect(expansionSql).toMatch(/form_id/i);
    expect(expansionSql).toMatch(/\bNULL\b/i);

    expect(
      expansionSql,
      "expanded rows and legacy rows must be constrained to reject partial shapes",
    ).toMatch(/CHECK\s*\(/i);
    expect(expansionSql).toMatch(/IS\s+NULL/i);
    expect(expansionSql).toMatch(/IS\s+NOT\s+NULL/i);

    expect(
      allSql,
      "pre-versioned verification must still check professional 800, clinical 1,000, surcharge 150 and fee 100",
    ).toMatch(
      /professional_doctorate[\s\S]{0,120}800[\s\S]{0,260}clinical_specialty_doctorate[\s\S]{0,120}1000/i,
    );
    expect(allSql).toMatch(/RAISE\s+EXCEPTION/i);
    expect(allSql).toMatch(/WHERE\s+total_stars\s+IS\s+NOT\s+NULL/i);
    expect(allSql).toMatch(
      /UPDATE\s+revision_requests[\s\S]{0,120}WHERE\s+fee_required/i,
    );

    for (const entry of SPEC_09_DEGREES) {
      expect(expansionSql).toContain(entry.degree);
    }
  });

  it("applies the expanded migration once and does not rerun it when the migration command is repeated", async () => {
    const files = repositoryMigrationFiles();
    const target = new FakeMigrationTarget();
    const outputLines: string[] = [];
    const runMigrationCommand = await loadMigrationCommand();

    const first = await runMigrationCommand({
      env: ticketEnv(),
      connect: async () => target,
      write: (line: string) => outputLines.push(line),
      writeError: (line: string) => outputLines.push(line),
    });
    expect(first).toBe(0);
    expect(target.applied).toEqual(files);
    const executedAfterFirst = target.committedStatements.length;
    expect(executedAfterFirst).toBe(files.length);

    const second = await runMigrationCommand({
      env: ticketEnv(),
      connect: async () => target,
      write: (line: string) => outputLines.push(line),
      writeError: (line: string) => outputLines.push(line),
    });
    expect(second).toBe(0);
    expect(target.applied).toEqual(files);
    expect(
      target.committedStatements.length,
      "rerunning migrations must not republish or reopen intake",
    ).toBe(executedAfterFirst);
  });
});
