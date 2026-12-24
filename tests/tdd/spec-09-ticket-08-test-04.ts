import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-08-ticket-09-harness";
import { LEGACY_MAJOR_MAPPINGS } from "./spec-09-ticket-08-harness";

describe("spec-09-ticket-08 intake conversion cutover runbook", () => {
  it("documents mapping legacy Major codes, writers stopped, verified backup and disposable PostgreSQL rehearsal", () => {
    const docs = operatorRunbookText();

    expect(docs).toMatch(/intakes+(?:conversion|cutover)|interrupteds+intake/i);
    for (const mapping of LEGACY_MAJOR_MAPPINGS) {
      const index = docs.indexOf(mapping.code);
      expect(
        index,
        "runbook must document mapping legacy code " + mapping.code,
      ).toBeGreaterThan(-1);
      expect(
        docs.slice(index, index + 240),
        "runbook must map " + mapping.code + " to " + mapping.label,
      ).toContain(mapping.label);
    }
    expect(docs).toMatch(
      /\b(?:stop|halt|shut\s*down)\b[\s\S]{0,160}\bwriters?\b|\bwriters?\s+(?:stopped|shutdown|shut\s+down)\b/i,
    );
    expect(docs).toMatch(
      /\bverif(?:y|ied)\b[\s\S]{0,120}\bbackup\b|\bbackup\b[\s\S]{0,120}\bverif(?:y|ied)\b/i,
    );
    expect(docs).toMatch(
      /\bdisposable\b[\s\S]{0,120}\bpostgres(?:ql)?\b(?:\s+\w+){0,3}\s+\bcopy\b|\bdisposable\s+(?:postgres(?:ql)?\s+)?(?:database|copy|instance)\b/i,
    );
  });

  it("documents rehearsing fresh, pre-versioned, two-Degree, partial and already-expanded Ticket 01 cases and verifying state before restart", () => {
    const docs = operatorRunbookText();

    for (const [label, pattern] of [
      ["fresh", /\bfresh\b/i],
      ["pre-versioned", /\bpre-?versioned\b/i],
      ["two-Degree", /\btwo-?Degree\b/i],
      ["partial", /\bpartial\b/i],
      ["already-expanded", /\balready[-\s]expanded\b/i],
    ] as const) {
      expect(docs, "runbook must exercise the " + label + " Ticket 01 case").toMatch(
        pattern,
      );
    }
    expect(docs).toMatch(/\bticket\s*0?1\b/i);
    expect(docs).toMatch(/\bpointer\b/i);
    expect(docs).toMatch(/\bhistory\b/i);
    expect(docs).toMatch(/\bfrozen\s+references?\b/i);
    expect(docs).toMatch(/\bpending\s+prompts?\b/i);
    expect(docs).toMatch(/\bbefore\s+restart(?:ing)?\b/i);
    expect(docs).toMatch(
      /\b(?:halt|stop)\b[\s\S]{0,180}\brestore\b[\s\S]{0,120}\b(?:backup|dump)\b|\bmismatch(?:es)?\b[\s\S]{0,200}\b(?:halt|stop|restore)\b/i,
    );
  });

  it("documents retiring obsolete menu jobs and callbacks, text Major resume, unbound offer refresh and idempotent reruns", () => {
    const docs = operatorRunbookText();

    expect(docs).toMatch(
      /\bobsolete\b[\s\S]{0,120}\bmenu\b[\s\S]{0,120}\bjobs?\b|\bretire(?:s|d)?\b[\s\S]{0,120}\bobsolete\b[\s\S]{0,120}\b(?:menu|jobs?|callbacks?)\b/i,
    );
    expect(docs).toMatch(/\bobsolete\b[\s\S]{0,80}\bcallbacks?\b|\breject(?:s|ed)?\b[\s\S]{0,120}\bold\b[\s\S]{0,80}\bbuttons?\b/i);
    expect(docs).toMatch(
      /\b(?:unfinished|interrupted)\b[\s\S]{0,100}\bmajor\b[\s\S]{0,120}\btext\b|\bmajor\b[\s\S]{0,100}\b(?:text\s+intake|as\s+text)\b/i,
    );
    expect(docs).toMatch(
      /\b(?:refresh|refreshes|refreshed)\b[\s\S]{0,100}\bunbound\s+offers?\b|\bunbound\s+offers?\b[\s\S]{0,100}\b(?:refresh|refreshes|refreshed)\b/i,
    );
    expect(docs).toMatch(/\breruns?\b|\bre-?run\b/i);
    expect(docs).toMatch(/\bpreserve[sd]?\b[\s\S]{0,100}\bconverted\s+text\b/i);
    expect(docs).toMatch(
      /\bnever\b[\s\S]{0,80}\breopen\b[\s\S]{0,60}\bquotes?\b|\breopen\s+\w*\s*quotes?\b[\s\S]{0,60}\bnever\b/i,
    );
    expect(docs).toMatch(
      /\bduplicate[sd]?\b[\s\S]{0,100}\bpending\s+work\b|\bno\s+duplicate\b[\s\S]{0,100}\b(?:pending\s+)?(?:work|jobs?)\b/i,
    );
  });
});
