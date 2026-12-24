import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-08-ticket-09-harness";

describe("spec-08-ticket-09 legacy upgrade and competing-session rehearsal", () => {
  it("documents rehearsing Ticket 01’s good and inconsistent legacy cases", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "release check must rehearse Ticket 01’s legacy upgrade cases",
    ).toMatch(/\bticket\s*0?1\b|\blegacy\s+(?:upgrade|case|data|records?)\b/i);
    expect(
      docs,
      "release check must cover both consistent and inconsistent legacy cases",
    ).toMatch(
      /\b(?:good|consistent|valid)\b[\s\S]{0,180}\binconsistent\b|\binconsistent\b[\s\S]{0,180}\b(?:good|consistent|valid)\b/i,
    );
    expect(
      docs,
      "release check must verify that fresh offers replace legacy Rush buttons",
    ).toMatch(
      /\bfresh\s+offers?\b[\s\S]{0,180}\breplace(?:s|d)?\b[\s\S]{0,120}\blegacy\b[\s\S]{0,80}\brush\b[\s\S]{0,80}\bbuttons?\b|\blegacy\b[\s\S]{0,80}\brush\b[\s\S]{0,80}\bbuttons?\b[\s\S]{0,180}\breplace(?:s|d)?\b[\s\S]{0,120}\bfresh\s+offers?\b/i,
    );
  });

  it("documents competing sessions holding binding through a save and reversing lock acquisition", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "release check must exercise competing sessions",
    ).toMatch(/\bcompeting\s+sessions?\b/i);
    expect(
      docs,
      "competing sessions must hold binding through a save",
    ).toMatch(
      /\bhold(?:s|ing)?\b[\s\S]{0,160}\bbinding\b[\s\S]{0,160}\bsave\b|\bbinding\b[\s\S]{0,120}\bhold(?:s|ing)?\b[\s\S]{0,120}\bsave\b/i,
    );
    expect(
      docs,
      "the rehearsal must reverse lock acquisition order",
    ).toMatch(
      /\breverse[sd]?\b[\s\S]{0,120}\block(?:\s+acquisition)?\b(?:\s+\w+){0,4}\b(?:order|sequence)?\b|\breverse\s+the\s+(?:lock(?:ing)?\s+)?order\b/i,
    );
    expect(
      docs,
      "the binding and first fee assessment must each observe a single committed version",
    ).toMatch(/\bsingle\s+committed\s+version\b/i);
    expect(
      docs,
      "the binding and first fee assessment must observe no mixed amounts",
    ).toMatch(/\bno\s+mixed\s+amounts?\b/i);
  });
});
