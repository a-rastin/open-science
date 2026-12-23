import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  backupScriptContent,
  createScriptWorkspace,
  listBackupDumpFiles,
  readCommandLog,
  requireScript,
  BACKUP_SCRIPT_PATH,
  runWorkspaceScript,
} from "./spec-07-ticket-07-harness";

describe("spec-07-ticket-07 daily PostgreSQL backup script", () => {
  it("runs pg_dump in custom format against the db service and writes outside the database volume", () => {
    requireScript(BACKUP_SCRIPT_PATH, "Host/ops daily backup");
    const workspace = createScriptWorkspace();
    try {
      const result = runWorkspaceScript(workspace, "backup.sh");
      expect(
        result.status,
        `backup script failed: ${result.output}`,
      ).toBe(0);

      const dumpFiles = listBackupDumpFiles(workspace);
      expect(
        dumpFiles.length,
        "backup script must write a dump file under BACKUP_DIR outside the pgdata volume",
      ).toBeGreaterThanOrEqual(1);

      const log = readCommandLog(workspace);
      const dumpInvocations = log
        .split("\n")
        .filter((line) => /pg_dump/.test(line));
      expect(
        dumpInvocations.length,
        "backup script must invoke pg_dump",
      ).toBeGreaterThan(0);
      expect(
        dumpInvocations.some((line) => /\bdb\b/.test(line)),
        "backup must target the Compose db service",
      ).toBe(true);
      expect(
        dumpInvocations.some((line) =>
          /(?:^|\s)(?:-Fc|--format(?:=|\s+)custom)(?:\s|$)/.test(line),
        ),
        "pg_dump must use custom format (-Fc / --format=custom)",
      ).toBe(true);

      for (const file of dumpFiles) {
        expect(
          file.content.toString("utf8"),
          "the database dump must not contain environment secrets",
        ).not.toContain("S07T07_DB_PASSWORD_SECRET");
      }
    } finally {
      workspace.cleanup();
    }
  });

  it("fails loudly and leaves no successful backup when pg_dump fails", () => {
    requireScript(BACKUP_SCRIPT_PATH, "Host/ops daily backup");
    const workspace = createScriptWorkspace();
    try {
      const result = runWorkspaceScript(workspace, "backup.sh", {
        FAKE_DUMP_FAIL: "1",
      });

      expect(
        result.status,
        "backup script must exit non-zero when pg_dump fails",
      ).not.toBe(0);
      expect(
        result.output.trim().length,
        "backup script must report the failure loudly on stderr/stdout",
      ).toBeGreaterThan(0);
      expect(
        listBackupDumpFiles(workspace).length,
        "a failed backup must not leave a backup file that looks successful",
      ).toBe(0);
    } finally {
      workspace.cleanup();
    }
  });

  it("is implemented as a shell script with fail-fast error handling", () => {
    const content = backupScriptContent();
    expect(content).toMatch(/^#!\/usr\/bin\/env\s+(?:ba)?sh|^#!\/(?:usr\/)?bin\/(?:ba)?sh/m);
    expect(content, "backup script should fail fast on errors").toMatch(/\bset\s+-[a-zA-Z]*e/);
  });
});
