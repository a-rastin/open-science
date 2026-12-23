import { afterEach, describe, expect, it } from "vitest";
import {
  FakeMigrationTarget,
  TICKET_SECRETS,
  cleanupMigrationsWorkspaces,
  createMigrationsWorkspace,
  createOutputCapture,
  loadMigrationCommand,
  ticketEnv,
} from "./spec-07-ticket-05-harness";

afterEach(() => {
  cleanupMigrationsWorkspaces();
});

describe("spec-07-ticket-05 migration command failure behavior", () => {
  it("exits non-zero without committing the failed migration, recording it, or applying later migrations", async () => {
    const workspace = createMigrationsWorkspace({
      "0001_first.sql": "CREATE TABLE first_table (id TEXT PRIMARY KEY);",
      "0002_bad.sql":
        "CREATE TABLE partial_table (id TEXT PRIMARY KEY); BOOM;",
      "0003_later.sql": "CREATE TABLE later_table (id TEXT PRIMARY KEY);",
    });
    const target = new FakeMigrationTarget();
    target.failExecuteWhenSqlIncludes = "BOOM";
    const output = createOutputCapture();
    const runMigrationCommand = await loadMigrationCommand();

    const code = await runMigrationCommand({
      env: ticketEnv(),
      connect: () => target,
      migrationsDir: workspace.migrationsDir,
      write: output.write,
      writeError: output.writeError,
    });

    expect(code).not.toBe(0);
    expect(target.applied).toEqual(["0001_first.sql"]);
    expect(target.committedStatements).toEqual([
      "CREATE TABLE first_table (id TEXT PRIMARY KEY);",
    ]);
    expect(target.committedStatements.join("\n")).not.toContain("BOOM");
    expect(target.committedStatements.join("\n")).not.toContain("PARTIAL");
    expect(
      target.calls.some((call) => call.type === "rollback"),
      "the failed migration transaction must roll back",
    ).toBe(true);
    expect(
      target.calls.some(
        (call) =>
          call.type === "execute" &&
          String(call.sql).includes("later_table"),
      ),
    ).toBe(false);
    expect(target.applied).not.toContain("0002_bad.sql");
    expect(target.applied).not.toContain("0003_later.sql");
    expect(output.stderr.join("\n").length).toBeGreaterThan(0);
    expect(output.text()).not.toContain(TICKET_SECRETS.databasePassword);
  });

  it("exits non-zero without leaking credentials when connecting to the migration target fails", async () => {
    const workspace = createMigrationsWorkspace({
      "0001_first.sql": "CREATE TABLE first_table (id TEXT PRIMARY KEY);",
    });
    const output = createOutputCapture();
    const runMigrationCommand = await loadMigrationCommand();
    const env = ticketEnv();

    const code = await runMigrationCommand({
      env,
      connect: async (databaseUrl) => {
        throw new Error(`connection failed for ${databaseUrl}`);
      },
      migrationsDir: workspace.migrationsDir,
      write: output.write,
      writeError: output.writeError,
    });

    expect(code).not.toBe(0);
    expect(output.text()).not.toContain(TICKET_SECRETS.databasePassword);
    expect(output.text()).not.toContain(TICKET_SECRETS.databaseUrl);
    expect(output.text()).not.toContain(TICKET_SECRETS.botToken);
    expect(output.text()).not.toContain(TICKET_SECRETS.webhookSecret);
  });

  it("fails before connecting when DATABASE_URL is missing and never echoes other secrets", async () => {
    const workspace = createMigrationsWorkspace({
      "0001_first.sql": "CREATE TABLE first_table (id TEXT PRIMARY KEY);",
    });
    const output = createOutputCapture();
    const runMigrationCommand = await loadMigrationCommand();
    const connectCalls: string[] = [];

    const code = await runMigrationCommand({
      env: ticketEnv({ DATABASE_URL: undefined }),
      connect: async (databaseUrl) => {
        connectCalls.push(databaseUrl);
        return new FakeMigrationTarget();
      },
      migrationsDir: workspace.migrationsDir,
      write: output.write,
      writeError: output.writeError,
    });

    expect(code).not.toBe(0);
    expect(connectCalls).toEqual([]);
    expect(output.text()).toContain("DATABASE_URL");
    expect(output.text()).not.toContain(TICKET_SECRETS.botToken);
    expect(output.text()).not.toContain(TICKET_SECRETS.webhookSecret);
    expect(output.text()).not.toContain(TICKET_SECRETS.databasePassword);
  });
});
