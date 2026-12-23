import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CHECK_BACKUP_SCRIPT_PATH,
  createScriptWorkspace,
  freshTimestamp,
  requireScript,
  runWorkspaceScript,
  setFileAge,
} from "./spec-07-ticket-07-harness";

function createDump(dir: string, name: string): string {
  const path = join(dir, name);
  writeFileSync(path, "PGDMP-FAKE-CUSTOM-ARCHIVE\n", "utf8");
  return path;
}

describe("spec-07-ticket-07 daily backup freshness check", () => {
  it("succeeds when a fresh backup exists under BACKUP_DIR", () => {
    requireScript(CHECK_BACKUP_SCRIPT_PATH, "Daily backup freshness check");
    const workspace = createScriptWorkspace();
    try {
      createDump(
        workspace.backupDir,
        `open-science-${freshTimestamp()}.dump`,
      );
      const result = runWorkspaceScript(workspace, "check-backup.sh");
      expect(
        result.status,
        `fresh backup check must succeed: ${result.output}`,
      ).toBe(0);
    } finally {
      workspace.cleanup();
    }
  });

  it("fails loudly when no backup exists", () => {
    requireScript(CHECK_BACKUP_SCRIPT_PATH, "Daily backup freshness check");
    const workspace = createScriptWorkspace();
    try {
      const result = runWorkspaceScript(workspace, "check-backup.sh");
      expect(
        result.status,
        "freshness check must fail when no backup exists",
      ).not.toBe(0);
      expect(
        result.output.trim().length,
        "freshness check must explain that the fresh backup is missing",
      ).toBeGreaterThan(0);
    } finally {
      workspace.cleanup();
    }
  });

  it("fails loudly when the newest backup is older than the acceptable timestamp", () => {
    requireScript(CHECK_BACKUP_SCRIPT_PATH, "Daily backup freshness check");
    const workspace = createScriptWorkspace();
    try {
      const stale = createDump(
        workspace.backupDir,
        "open-science-20240101T000000Z.dump",
      );
      setFileAge(stale, 3);
      const result = runWorkspaceScript(workspace, "check-backup.sh");
      expect(
        result.status,
        "freshness check must fail for a backup older than 24 hours",
      ).not.toBe(0);
      expect(
        result.output.trim().length,
        "freshness check must report the stale backup loudly",
      ).toBeGreaterThan(0);
    } finally {
      workspace.cleanup();
    }
  });
});
