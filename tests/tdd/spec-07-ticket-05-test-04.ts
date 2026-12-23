import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadMigrationModule,
  loadSetWebhookModule,
} from "./spec-07-ticket-05-harness";

const APP_BOOT_AND_REQUEST_SOURCES = [
  "src/app/config.ts",
  "src/app/lifecycle.ts",
  "src/app/logger.ts",
  "src/app/server.ts",
  "src/app/operations/index.ts",
];

describe("spec-07-ticket-05 migrations and webhook setup are one-off commands only", () => {
  it("exposes migration and webhook registration as explicit command modules", async () => {
    const migrationModule = await loadMigrationModule();
    expect(typeof migrationModule.runMigrationCommand).toBe("function");

    const webhookModule = await loadSetWebhookModule();
    expect(typeof webhookModule.runSetWebhookCommand).toBe("function");
  });

  it("does not run or import migrations during application boot or request handling", async () => {
    await loadMigrationModule();
    for (const relativePath of APP_BOOT_AND_REQUEST_SOURCES) {
      const source = readFileSync(join(process.cwd(), relativePath), "utf8");
      expect(
        source,
        `${relativePath} must not import or invoke the migration command`,
      ).not.toMatch(
        /ops\/migrate|runMigrationCommand|runMigrations|applyMigrations|db\/migrations/i,
      );
    }
  });

  it("does not wire migrations into automatic package lifecycle scripts", async () => {
    await loadSetWebhookModule();
    const packageJson = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf8"),
    );
    const scripts: Record<string, string> = packageJson.scripts ?? {};
    for (const [name, command] of Object.entries(scripts)) {
      if (/migrat/i.test(name)) continue;
      expect(
        command,
        `package script ${name} must not run migrations automatically`,
      ).not.toMatch(/ops\/migrate|migrat/i);
    }
  });
});
