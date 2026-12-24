import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-08-ticket-09-harness";

describe("spec-08-ticket-09 racing saves and replaying an earlier UUID", () => {
  it("documents last commit wins, original-publication replay and unchanged existing quotes and fees", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "release check must race two saves",
    ).toMatch(/\brace\b[\s\S]{0,140}\btwo\b[\s\S]{0,80}\bsaves?\b|\btwo\s+saves?\b[\s\S]{0,100}\brace\b/i);
    expect(
      docs,
      "release check must replay the earlier form UUID",
    ).toMatch(
      /\breplay\b[\s\S]{0,140}\b(?:earlier|original|prior|known)\b[\s\S]{0,100}\b(?:UUID|form)\b|\b(?:earlier|original|prior|known)\b[\s\S]{0,100}\b(?:UUID|form)\b[\s\S]{0,140}\breplay\b/i,
    );
    expect(
      docs,
      "racing saves must document that last commit wins",
    ).toMatch(/\blast\s+commit\s+wins\b/i);
    expect(
      docs,
      "replay must identify the original publication without moving the pointer",
    ).toMatch(
      /\breplay\b[\s\S]{0,160}\boriginal\s+publication\b[\s\S]{0,120}\b(?:without\s+moving|does\s+not\s+move|without\s+advancing)\b[\s\S]{0,80}\bpointer\b|\breplay\b[\s\S]{0,180}\b(?:without\s+moving|does\s+not\s+move|without\s+advancing)\b[\s\S]{0,80}\bpointer\b/i,
    );
    expect(
      docs,
      "release check must verify existing quotes and fees remain unchanged",
    ).toMatch(
      /\b(?:existing\s+)?quotes?\b[\s\S]{0,140}\bfees?\b[\s\S]{0,140}\bunchanged\b|\bunchanged\b[\s\S]{0,140}\bquotes?\b[\s\S]{0,140}\bfees?\b/i,
    );
  });
});
