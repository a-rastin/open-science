import { copyFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BACKUP_SECRETS,
  BACKUP_SCRIPT_PATH,
  agedBackupName,
  createScriptWorkspace,
  findSecretBackupFiles,
  isDumpFile,
  listBackupDumpFiles,
  listWorkspaceFiles,
  readCommandLog,
  requireScript,
  runWorkspaceScript,
  setFileAge,
} from "./spec-07-ticket-07-harness";

describe("spec-07-ticket-07 backup retention and separate secret backup", () => {
  it("retains recent backups and prunes backups older than 14 days", () => {
    requireScript(BACKUP_SCRIPT_PATH, "Host/ops daily backup");
    const workspace = createScriptWorkspace();
    try {
      const firstRun = runWorkspaceScript(workspace, "backup.sh");
      expect(firstRun.status, `first backup failed: ${firstRun.output}`).toBe(0);
      const initialDumps = listBackupDumpFiles(workspace);
      expect(initialDumps.length).toBeGreaterThanOrEqual(1);

      const currentName = initialDumps[0].relativePath.split("/").pop()!;
      const oldName = agedBackupName(currentName, 20);
      const oldPath = join(workspace.backupDir, oldName);
      copyFileSync(initialDumps[0].path, oldPath);
      setFileAge(oldPath, 20);

      const secondRun = runWorkspaceScript(workspace, "backup.sh");
      expect(secondRun.status, `second backup failed: ${secondRun.output}`).toBe(0);

      const remaining = listBackupDumpFiles(workspace);
      expect(
        remaining.some((file) => file.relativePath === oldName),
        `backups older than 14 days (${oldName}) must be pruned after a successful backup`,
      ).toBe(false);
      expect(
        remaining.length,
        "a current backup must remain after pruning old backups",
      ).toBeGreaterThanOrEqual(1);
      const newest = Math.max(
        ...remaining.map((file) =>
          Date.now() - statSync(file.path).mtimeMs,
        ),
      );
      expect(newest, "retained backup must be fresh").toBeLessThan(24 * 60 * 60 * 1000);
    } finally {
      workspace.cleanup();
    }
  });

  it("backs up environment secrets separately from the database dump", () => {
    requireScript(BACKUP_SCRIPT_PATH, "Host/ops daily backup");
    const workspace = createScriptWorkspace();
    try {
      const result = runWorkspaceScript(workspace, "backup.sh");
      expect(result.status, `backup failed: ${result.output}`).toBe(0);

      const dumps = listBackupDumpFiles(workspace);
      expect(dumps.length).toBeGreaterThanOrEqual(1);
      for (const file of dumps) {
        const content = file.content.toString("utf8");
        expect(content, "dump must not embed the database password").not.toContain(
          BACKUP_SECRETS.databasePassword,
        );
        expect(content, "dump must not embed the Telegram bot token").not.toContain(
          BACKUP_SECRETS.botToken,
        );
        expect(content, "dump must not embed the webhook secret").not.toContain(
          BACKUP_SECRETS.webhookSecret,
        );
      }

      const secretBackups = findSecretBackupFiles(workspace);
      expect(
        secretBackups.length,
        "secrets must be backed up separately from the pg_dump output",
      ).toBeGreaterThanOrEqual(1);
      const combinedSecrets = secretBackups
        .map((file) => file.content.toString("utf8"))
        .join("\n");
      expect(combinedSecrets).toContain(BACKUP_SECRETS.databasePassword);
      expect(combinedSecrets).toContain(BACKUP_SECRETS.botToken);
      expect(combinedSecrets).toContain(BACKUP_SECRETS.webhookSecret);

      const backupFiles = listWorkspaceFiles(workspace.backupDir).filter(
        (file) => !isDumpFile(file),
      );
      expect(
        backupFiles.length,
        "the backup directory must also retain the separate secrets backup",
      ).toBeGreaterThanOrEqual(1);
    } finally {
      workspace.cleanup();
    }
  });
});
