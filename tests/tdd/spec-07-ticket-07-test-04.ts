import { describe, expect, it } from "vitest";
import { collectOperatorDocs } from "./spec-07-ticket-06-harness";
import {
  backupScriptContent,
  checkBackupScriptContent,
  BACKUP_SCRIPT_PATH,
  CHECK_BACKUP_SCRIPT_PATH,
  requireScript,
} from "./spec-07-ticket-07-harness";

function operatorDocsText(): string {
  const docs = collectOperatorDocs();
  expect(
    docs.length,
    "operator documentation must exist (for example README.md or docs/*.md)",
  ).toBeGreaterThan(0);
  return docs.map((doc) => doc.content).join("\n");
}

describe("spec-07-ticket-07 daily timer and retention documentation", () => {
  it("documents a daily host/ops timer runbook for custom-format pg_dump outside the database volume", () => {
    const docs = operatorDocsText();

    expect(docs, "documentation must describe pg_dump backups").toMatch(/pg_dump/);
    expect(
      docs,
      "documentation must specify custom format (-Fc or --format=custom)",
    ).toMatch(/(?:-Fc\b|--format(?:=|\s+)custom)/);
    expect(
      docs,
      "documentation must describe the daily backup schedule/timer",
    ).toMatch(/\b(?:daily|every\s+day|once\s+a\s+day)\b/i);
    expect(
      docs,
      "documentation must name a host/ops timer (systemd timer or cron) for the daily backup",
    ).toMatch(/\b(?:systemd\s+timer|timer|cron|schedule[ds]?)\b/i);
    expect(
      docs,
      "documentation must state backups are written outside the database/pgdata container volume",
    ).toMatch(
      /(?:outside|off[- ]?volume|separate\s+from)[\s\S]{0,180}(?:pgdata|database|container)[\s\S]{0,80}\bvolume\b|(?:pgdata|database|container)[\s\S]{0,80}\bvolume\b[\s\S]{0,180}(?:outside|off[- ]?volume)/i,
    );
    expect(
      docs,
      "documentation must state at least 14 days of backup retention",
    ).toMatch(/14\s*(?:days?|d)\b/i);
    expect(docs).toMatch(/\b(?:retain|retention|prun(?:e|es|ed|ing))\b/i);
  });

  it("documents that secrets are backed up separately and never embedded in the database dump", () => {
    const docs = operatorDocsText();

    expect(docs).toMatch(/secrets?/i);
    expect(
      docs,
      "documentation must state secrets are backed up separately from the database dump",
    ).toMatch(
      /secrets?[\s\S]{0,180}(?:separate|separately|apart|own\s+backup)|(?:separate|separately|apart)[\s\S]{0,180}secrets?/i,
    );
    expect(
      docs,
      "documentation must state secrets are not included/embedded in the dump",
    ).toMatch(
      /(?:not|never|outside)[\s\S]{0,100}(?:includ(?:e|ed|ing)|embed(?:ded)?|in)\s+(?:in\s+)?(?:the\s+)?(?:database\s+)?dump|secrets?[\s\S]{0,120}(?:not|never)[\s\S]{0,120}dump/i,
    );
  });

  it("ships the daily backup and freshness check scripts referenced by the timer runbook", () => {
    requireScript(BACKUP_SCRIPT_PATH, "Host/ops daily backup");
    requireScript(CHECK_BACKUP_SCRIPT_PATH, "Daily backup freshness check");
    expect(backupScriptContent().length).toBeGreaterThan(0);
    expect(checkBackupScriptContent().length).toBeGreaterThan(0);

    const docs = operatorDocsText();
    expect(
      docs,
      "documentation must reference the daily backup script",
    ).toMatch(/ops\/backup\.sh|backup\.sh/);
    expect(
      docs,
      "documentation must describe the daily backup freshness check",
    ).toMatch(/check-backup\.sh|fresh(?:ness)?\s+(?:backup|check)|acceptable\s+timestamp|backup\s+exists/i);
  });
});
