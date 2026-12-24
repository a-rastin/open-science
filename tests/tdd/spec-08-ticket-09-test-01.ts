import { describe, expect, it } from "vitest";
import {
  ORDINARY_XTR_LIMITS,
  ORDINARY_XTR_SOURCE,
  TELEGRAM_XTR_INVOICE_LIMITS,
  TELEGRAM_XTR_INVOICE_LIMITS_SOURCE,
  operatorRunbookText,
} from "./spec-08-ticket-09-harness";

describe("spec-08-ticket-09 release runbook prerequisites and adapter limits", () => {
  it("records verified ordinary XTR invoice bounds and Telegram source beside the adapter", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "release runbook must state the ordinary XTR invoice bounds of 1 to 10,000 Stars",
    ).toMatch(
      /\bxtr\b[\s\S]{0,160}\b(?:ordinary\s+)?(?:invoice\s+)?(?:bounds?|limits?)\b[\s\S]{0,160}\b1\b[\s\S]{0,80}\b10,?000\b|\b(?:ordinary\s+)?(?:invoice\s+)?(?:bounds?|limits?)\b[\s\S]{0,120}\b1\b[\s\S]{0,60}\b10,?000\b[\s\S]{0,120}\bxtr\b/i,
    );
    expect(
      docs,
      "release runbook must cite the Telegram source for the XTR invoice bounds",
    ).toContain(ORDINARY_XTR_SOURCE);
    expect(
      docs,
      "release runbook must not derive invoice bounds from subscription limits",
    ).not.toMatch(/\bsubscription\s+limits?\b/i);

    expect(TELEGRAM_XTR_INVOICE_LIMITS).toEqual(ORDINARY_XTR_LIMITS);
    expect(TELEGRAM_XTR_INVOICE_LIMITS_SOURCE).toBe(ORDINARY_XTR_SOURCE);
    expect(TELEGRAM_XTR_INVOICE_LIMITS_SOURCE.toLowerCase()).not.toContain(
      "subscription",
    );
  });

  it("documents backup, writer shutdown, one-off migration, failure stop conditions and compatible rollback", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "release runbook must back up PostgreSQL before the upgrade",
    ).toMatch(/\bback\s*up\b[\s\S]{0,160}\bpostgres(?:ql)?\b|\bpostgres(?:ql)?\b[\s\S]{0,160}\bback\s*up\b/i);
    expect(
      docs,
      "release runbook must shut down old writers before the one-off migration",
    ).toMatch(
      /\bwriter\s+shutdown\b|\b(?:stop|halt|shut\s*down)\b[\s\S]{0,160}\b(?:old\s+)?(?:writers?|writes?)\b|\b(?:stop|halt|shut\s*down)\b[\s\S]{0,100}\b(?:old\s+)?app(?:lication)?\b[\s\S]{0,140}\bmigrat(?:e|ion)/i,
    );
    expect(
      docs,
      "release runbook must run migrations once as a one-off step",
    ).toMatch(
      /\bone[- ]off\b[\s\S]{0,160}\bmigrat(?:e|ion|ions)?\b|\bmigrat(?:e|ion|ions)?\b[\s\S]{0,160}\bone[- ]off\b/i,
    );
    expect(
      docs,
      "release runbook must state failure stop conditions",
    ).toMatch(
      /\b(?:failure|failed)\b[\s\S]{0,80}\bstop(?:ping)?\b|\bstop(?:ping)?\b[\s\S]{0,80}\bconditions?\b|\b(?:halt|abort)\b[\s\S]{0,160}\b(?:check|migration|verification)[\s\S]{0,80}\bfail/i,
    );
    expect(
      docs,
      "release runbook must document a compatible rollback",
    ).toMatch(
      /\brollback\b[\s\S]{0,260}\bcompatib(?:le|ility)\b|\bcompatib(?:le|ility)\b[\s\S]{0,260}\brollback\b/i,
    );
  });

  it("requires manual checks on a disposable PostgreSQL copy rather than an automated SQL suite", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "release checks must use a disposable PostgreSQL copy",
    ).toMatch(
      /\bdisposable\b[\s\S]{0,120}\bpostgres(?:ql)?\b(?:\s+\w+){0,3}\s+\bcopy\b|\bdisposable\s+(?:postgres(?:ql)?\s+)?(?:database|copy|instance)\b/i,
    );
    expect(
      docs,
      "release checks must state that SQL checks are manual, not an automated SQL suite",
    ).toMatch(
      /(?:not|no|rather\s+than|instead\s+of)[\s\S]{0,120}\bautomated?\s+sql\s+suite\b|\bno\s+automated\s+sql\b/i,
    );
  });
});
