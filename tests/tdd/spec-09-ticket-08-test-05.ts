import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-08-ticket-09-harness";

describe("spec-09-ticket-08 manual PostgreSQL concurrency rehearsals", () => {
  it("documents racing publication against Draft creation, Degree selection and binding in both lock orders", () => {
    const docs = operatorRunbookText();

    expect(docs).toMatch(
      /\bpublication\b[\s\S]{0,260}\bdraft\s+creation\b|\bdraft\s+creation\b[\s\S]{0,260}\bpublication\b/i,
    );
    expect(docs).toMatch(/degree\s+selection/i);
    expect(docs).toMatch(/binding\b/i);
    expect(docs).toMatch(/\bboth\s+(?:lock\s+)?orders?\b/i);
    expect(docs).toMatch(/\bseparate\b[\s\S]{0,120}\bpostgres(?:ql)?\b[\s\S]{0,120}\bsessions?\b|\bpostgres(?:ql)?\b[\s\S]{0,120}\bsessions?\b[\s\S]{0,120}\bdisposable\b/i);

    expect(docs).toMatch(
      /\bpause\s+first\b[\s\S]{0,180}\b(?:reject|refus|deny|block)[a-z]*\b[\s\S]{0,100}\b(?:new\s+)?intake\b/i,
    );
    expect(docs).toMatch(
      /\bselection\s+first\b[\s\S]{0,180}\bsurviv[a-z]*\b[\s\S]{0,80}\bpause\b/i,
    );
    expect(docs).toMatch(
      /\bbinding\s+first\b[\s\S]{0,180}\b(?:freez|fix)[a-z]*\b[\s\S]{0,80}\b(?:old\s+)?split\b/i,
    );
    expect(docs).toMatch(
      /\bchanged\s+totals?\b[\s\S]{0,180}\b(?:require|need|ask)[a-z]*\b[\s\S]{0,120}\b(?:another|fresh|new)\s+choice\b/i,
    );
    expect(docs).toMatch(/\bno\s+mixed\s+pair\b/i);
    expect(docs).toMatch(
      /\b(?:no|never)\b[\s\S]{0,80}\bsecond\s+obligation\b/i,
    );
  });

  it("documents racing Manager saves and replaying an earlier form after a pause without pointer reversal", () => {
    const docs = operatorRunbookText();

    expect(docs).toMatch(
      /\brace\b[\s\S]{0,120}\bmanager\b[\s\S]{0,100}\bsaves?\b|\bmanager\s+saves?\b[\s\S]{0,120}\brace\b/i,
    );
    expect(docs).toMatch(
      /\breplay\b[\s\S]{0,180}\bearlier\s+form\b|\bearlier\s+form\b[\s\S]{0,180}\breplay\b/i,
    );
    expect(docs).toMatch(/\bpause\b[\s\S]{0,240}\breplay\b|\breplay\b[\s\S]{0,240}\bpause\b/i);
    expect(docs).toMatch(
      /\bone\s+history\s+row\b[\s\S]{0,80}\b(?:per|for\s+each|for\s+every)\b[\s\S]{0,40}\bfresh\s+UUID\b/i,
    );
    expect(docs).toMatch(
      /\bno\s+pointer\s+reversal\b|\bpointer\b[\s\S]{0,80}\b(?:never|does\s+not|must\s+not)\b[\s\S]{0,40}\b(?:reverse|move\s+back|go\s+back)\b/i,
    );
  });

  it("keeps SQL rehearsals manual per System Design §2.6 and retains spec-11's stopped-writer empty-Orders check without erasing Orders", () => {
    const docs = operatorRunbookText();

    expect(docs).toMatch(/(?:\u00a7\s*)?2\.6/);
    expect(docs).toMatch(
      /(?:not|no|rather\s+than|instead\s+of)[\s\S]{0,120}\bautomated?\s+sql\s+suite\b|\bno\s+automated\s+sql\b/i,
    );
    expect(docs).toMatch(/\bspec-11\b/i);
    expect(docs).toMatch(/\bempty\b[\s\S]{0,80}\borders\b/i);
    expect(docs).toMatch(
      /\b(?:stopped|stop|halt)\b[\s\S]{0,100}\bwriters?\b|\bwriters?\s+(?:stopped|shutdown|shut\s+down)\b/i,
    );
    expect(docs).toMatch(
      /\b(?:never|not|must\s+not)\b[\s\S]{0,100}\b(?:delete|erase|remove|truncate|clear)[sd]?\b[\s\S]{0,80}\borders?\b|\borders?\b[\s\S]{0,100}\b(?:never|not)\b[\s\S]{0,80}\b(?:deleted|erased|removed|truncated|cleared)\b/i,
    );
  });
});
