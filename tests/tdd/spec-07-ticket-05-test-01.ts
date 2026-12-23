import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXPECTED_PERSISTENT_TABLES,
  MIGRATIONS_DIR,
  readRepositoryMigration,
  repositoryMigrationFiles,
} from "./spec-07-ticket-05-harness";

describe("spec-07-ticket-05 forward-only SQL migrations in the repository", () => {
  it("checks in numbered forward-only SQL migrations in repository order", () => {
    expect(
      existsSync(MIGRATIONS_DIR),
      "SQL migrations must be checked in under src/db/migrations",
    ).toBe(true);

    const files = repositoryMigrationFiles();
    expect(files.length).toBeGreaterThan(0);

    const numericPrefixes: string[] = [];
    for (const file of files) {
      expect(file, `${file} must be a numbered SQL migration`).toMatch(
        /^\d+_[A-Za-z0-9_-]+\.sql$/,
      );
      expect(
        file.toLowerCase(),
        `${file} must not be a down or rollback migration`,
      ).not.toMatch(/(down|rollback|revert|undo)/);
      numericPrefixes.push(file.match(/^(\d+)_/)![1]);
      const sql = readRepositoryMigration(file);
      expect(sql.trim().length, `${file} must not be empty`).toBeGreaterThan(0);
      expect(sql, `${file} must contain SQL DDL`).toMatch(
        /CREATE\s+TABLE/i,
      );
    }

    expect(new Set(numericPrefixes).size).toBe(numericPrefixes.length);
    const onDisk = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    expect(files).toEqual(onDisk);
  });

  it("covers every persistent table and constraint from earlier specifications", () => {
    const combined = repositoryMigrationFiles()
      .map((file) => readRepositoryMigration(file))
      .join("\n");

    for (const table of EXPECTED_PERSISTENT_TABLES) {
      const createTable = new RegExp(
        `CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(?:"?\\w+"?\\.)?"?${table}"?\\s*\\(`,
        "i",
      );
      expect(
        combined,
        `migration SQL must create table ${table}`,
      ).toMatch(createTable);
    }

    expect(combined).toMatch(/\bCHECK\b/i);
    expect(combined).toMatch(/\bUNIQUE\b/i);
    expect(combined).toMatch(/\bREFERENCES\b/i);
    expect(combined).toMatch(/\bPRIMARY\s+KEY\b/i);
    expect(combined).not.toMatch(/\bDROP\s+TABLE\b/i);
  });
});
