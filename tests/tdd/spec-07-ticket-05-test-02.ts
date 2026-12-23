import { afterEach, describe, expect, it } from "vitest";
import {
  FakeMigrationTarget,
  TICKET_SECRETS,
  cleanupMigrationsWorkspaces,
  createMigrationsWorkspace,
  createOutputCapture,
  loadMigrationCommand,
  repositoryMigrationFiles,
  ticketEnv,
  writeMigration,
} from "./spec-07-ticket-05-harness";

afterEach(() => {
  cleanupMigrationsWorkspaces();
});

describe("spec-07-ticket-05 migration command ordering and idempotence", () => {
  it("applies unapplied migrations once in repository order, records them, and skips already applied migrations", async () => {
    const workspace = createMigrationsWorkspace({
      "0003_third.sql": "CREATE TABLE third_table (id TEXT PRIMARY KEY);",
      "0001_first.sql": "CREATE TABLE first_table (id TEXT PRIMARY KEY);",
      "0002_second.sql": "CREATE TABLE second_table (id TEXT PRIMARY KEY);",
    });
    const target = new FakeMigrationTarget();
    const connectCalls: string[] = [];
    const output = createOutputCapture();
    const runMigrationCommand = await loadMigrationCommand();

    const firstCode = await runMigrationCommand({
      env: ticketEnv(),
      connect: async (databaseUrl) => {
        connectCalls.push(databaseUrl);
        return target;
      },
      migrationsDir: workspace.migrationsDir,
      write: output.write,
      writeError: output.writeError,
    });

    expect(firstCode).toBe(0);
    expect(connectCalls).toEqual([TICKET_SECRETS.databaseUrl]);
    expect(target.applied).toEqual([
      "0001_first.sql",
      "0002_second.sql",
      "0003_third.sql",
    ]);
    expect(target.committedStatements).toEqual([
      "CREATE TABLE first_table (id TEXT PRIMARY KEY);",
      "CREATE TABLE second_table (id TEXT PRIMARY KEY);",
      "CREATE TABLE third_table (id TEXT PRIMARY KEY);",
    ]);
    expect(target.calls.filter((call) => call.type === "begin")).toHaveLength(3);

    const executeCount = target.calls.filter(
      (call) => call.type === "execute",
    ).length;
    const recordCount = target.calls.filter(
      (call) => call.type === "record",
    ).length;
    const transactionCount = target.calls.filter(
      (call) => call.type === "begin",
    ).length;

    const secondCode = await runMigrationCommand({
      env: ticketEnv(),
      connect: () => target,
      migrationsDir: workspace.migrationsDir,
      write: output.write,
      writeError: output.writeError,
    });

    expect(secondCode).toBe(0);
    expect(connectCalls).toEqual([
      TICKET_SECRETS.databaseUrl,
      TICKET_SECRETS.databaseUrl,
    ]);
    expect(target.applied).toEqual([
      "0001_first.sql",
      "0002_second.sql",
      "0003_third.sql",
    ]);
    expect(target.committedStatements).toHaveLength(3);
    expect(
      target.calls.filter((call) => call.type === "execute"),
    ).toHaveLength(executeCount);
    expect(
      target.calls.filter((call) => call.type === "record"),
    ).toHaveLength(recordCount);
    expect(
      target.calls.filter((call) => call.type === "begin"),
    ).toHaveLength(transactionCount);

    writeMigration(
      workspace.migrationsDir,
      "0004_fourth.sql",
      "CREATE TABLE fourth_table (id TEXT PRIMARY KEY);",
    );

    const thirdCode = await runMigrationCommand({
      env: ticketEnv(),
      connect: () => target,
      migrationsDir: workspace.migrationsDir,
      write: output.write,
      writeError: output.writeError,
    });

    expect(thirdCode).toBe(0);
    expect(target.applied).toEqual([
      "0001_first.sql",
      "0002_second.sql",
      "0003_third.sql",
      "0004_fourth.sql",
    ]);
    expect(target.committedStatements).toEqual([
      "CREATE TABLE first_table (id TEXT PRIMARY KEY);",
      "CREATE TABLE second_table (id TEXT PRIMARY KEY);",
      "CREATE TABLE third_table (id TEXT PRIMARY KEY);",
      "CREATE TABLE fourth_table (id TEXT PRIMARY KEY);",
    ]);
    expect(output.text()).not.toContain(TICKET_SECRETS.databasePassword);
    expect(output.text()).not.toContain(TICKET_SECRETS.databaseUrl);
  });

  it("applies the checked-in repository migrations by default in repository order", async () => {
    const expectedIds = repositoryMigrationFiles();
    expect(expectedIds.length).toBeGreaterThan(0);

    const target = new FakeMigrationTarget();
    const output = createOutputCapture();
    const runMigrationCommand = await loadMigrationCommand();

    const code = await runMigrationCommand({
      env: ticketEnv(),
      connect: async () => target,
      write: output.write,
      writeError: output.writeError,
    });

    expect(code).toBe(0);
    expect(target.applied).toEqual(expectedIds);
    expect(target.applied).toHaveLength(expectedIds.length);
  });
});
