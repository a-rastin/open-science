import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-07-ticket-08-harness";

describe("spec-07-ticket-08 runbook rollback", () => {
  it("documents rollback with the previous image and restoring the backup for incompatible migrations", () => {
    const docs = operatorRunbookText();

    expect(docs, "runbook must document a rollback procedure").toMatch(
      /\brollback\b/i,
    );
    expect(
      docs,
      "rollback must use the previous app image",
    ).toMatch(
      /\b(?:previous|prior|old)\b[\s\S]{0,100}\bimage\b|\bimage\b[\s\S]{0,100}\b(?:previous|prior|old)\b/i,
    );
    expect(
      docs,
      "rollback must mention restoring the backup when a migration is incompatible",
    ).toMatch(
      /\bmigrat(?:e|ion|ions)?\b[\s\S]{0,220}\b(?:incompatible|breaking)\b|\b(?:incompatible|breaking)\b[\s\S]{0,160}\bmigrat(?:e|ion|ions)?\b/i,
    );
    expect(
      docs,
      "rollback must restore the backup/dump when needed",
    ).toMatch(
      /\brestore\b[\s\S]{0,140}\b(?:backup|dump)\b|\b(?:backup|dump)\b[\s\S]{0,140}\brestore\b/i,
    );
  });
});
