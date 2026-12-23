import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-07-ticket-08-harness";

describe("spec-07-ticket-08 runbook recovery model, redaction, and manual smoke checks", () => {
  it("records the single-VPS recovery model, references backup/restore, keeps data redacted, and requires manual smoke verification", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "runbook must state the single-VPS recovery model",
    ).toMatch(
      /\bsingle[- ]vps\b|\bone\s+vps\b|\bsingle\s+(?:virtual\s+)?(?:private\s+)?server\b/i,
    );
    expect(
      docs,
      "runbook must reference the backup and restore procedure",
    ).toMatch(
      /\bbackup\b[\s\S]{0,120}\brestore\b|\brestore\b[\s\S]{0,120}\bbackup\b|ops\/backup\.sh[\s\S]{0,200}pg_restore|pg_restore[\s\S]{0,200}ops\/backup\.sh/i,
    );
    expect(
      docs,
      "runbook must require logs/diagnostics to keep secrets and personal data redacted",
    ).toMatch(
      /\bredact(?:ed|ion)?\b[\s\S]{0,260}\b(?:secrets?|personal\s+data)\b|\b(?:secrets?|personal\s+data)\b[\s\S]{0,260}\bredact(?:ed|ion)?\b/i,
    );
    expect(
      docs,
      "runbook must state that release smoke checks remain manual verification",
    ).toMatch(
      /\bmanual(?:ly)?\b[\s\S]{0,160}\bsmoke\b|\bsmoke\b[\s\S]{0,160}\bmanual(?:ly)?\b/i,
    );
  });
});
