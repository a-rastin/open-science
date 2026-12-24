import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-08-ticket-09-harness";

describe("spec-08-ticket-09 restart and restore rehearsal with Manager changes", () => {
  it("documents verifying pointer, history, frozen references, splits, fees and pending invoice recovery without reseeding", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "release check must restart and restore a backup containing Manager changes",
    ).toMatch(
      /\brestart\b[\s\S]{0,200}\brestore\b[\s\S]{0,200}\bbackup\b[\s\S]{0,200}\bmanager\b[\s\S]{0,100}\bchanges?\b|\brestore\b[\s\S]{0,200}\bbackup\b[\s\S]{0,200}\brestart\b/i,
    );
    expect(
      docs,
      "before reopening writes the runbook must verify the singleton pointer",
    ).toMatch(/\b(?:singleton\s+)?pointer\b/i);
    expect(
      docs,
      "before reopening writes the runbook must verify complete history",
    ).toMatch(/\b(?:complete|full|intact)\s+history\b|\bhistory\b[\s\S]{0,80}\b(?:complete|full|intact)\b/i);
    expect(
      docs,
      "before reopening writes the runbook must verify frozen references",
    ).toMatch(
      /\bfrozen\s+references?\b|\b(?:frozen|quoted)\b[\s\S]{0,80}\breferences?\b/i,
    );
    expect(
      docs,
      "before reopening writes the runbook must verify splits",
    ).toMatch(/\b(?:splits?|halves)\b/i);
    expect(
      docs,
      "before reopening writes the runbook must verify fees",
    ).toMatch(/\bfees?\b/i);
    expect(
      docs,
      "before reopening writes the runbook must verify pending invoice recovery",
    ).toMatch(/\bpending\s+invoices?\b[\s\S]{0,120}\brecover(?:y|ed|s)?\b|\brecover(?:y|ed|s)?\b[\s\S]{0,120}\bpending\s+invoices?\b/i);
    expect(
      docs,
      "the restore rehearsal must verify values without reseeding",
    ).toMatch(
      /\bwithout\s+re-?seed(?:ing)?\b|\bno\s+re-?seed(?:ing)?\b|\bnever\s+re-?seed/i,
    );
  });

  it("documents expected results and how to halt and restore if checks fail", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "the restore rehearsal must document expected results",
    ).toMatch(/\bexpected\s+results?\b/i);
    expect(
      docs,
      "the runbook must document how to halt writes if checks fail",
    ).toMatch(
      /\b(?:halt|stop|keep\s+closed|do\s+not\s+reopen)\b[\s\S]{0,160}\b(?:writes?|write\s+access|traffic)\b|\b(?:if|when)\b[\s\S]{0,120}\bchecks?\b[\s\S]{0,80}\bfail[\s\S]{0,160}\b(?:halt|stop|restore)\b/i,
    );
    expect(
      docs,
      "the runbook must document restoring if checks fail",
    ).toMatch(
      /\b(?:halt|stop|fail(?:s|ed)?)\b[\s\S]{0,180}\brestore\b[\s\S]{0,120}\b(?:backup|dump)\b|\brestore\b[\s\S]{0,120}\b(?:backup|dump)\b[\s\S]{0,180}\b(?:halt|stop|fail(?:s|ed)?)\b/i,
    );
  });
});
