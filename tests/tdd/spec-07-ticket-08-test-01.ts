import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-07-ticket-08-harness";

describe("spec-07-ticket-08 runbook prerequisites", () => {
  it("documents Manager Start, bot posting rights, Stars payments, and destination-chat durability", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "runbook must document that the Manager has pressed Start in the bot chat",
    ).toMatch(
      /\bmanager\b[\s\S]{0,160}\bstart\b[\s\S]{0,100}\bchat\b|\bmanager\b[\s\S]{0,100}\bchat\b[\s\S]{0,100}\bstart\b/i,
    );
    expect(
      docs,
      "runbook must document that the bot has posting rights in the private delivery chat",
    ).toMatch(
      /\b(?:posting\s+rights?|rights?\s+to\s+post|permission\s+to\s+post|able\s+to\s+post)\b[\s\S]{0,160}\b(?:delivery|destination)\s+chat\b|\b(?:delivery|destination)\s+chat\b[\s\S]{0,160}\b(?:posting|post)\b/i,
    );
    expect(
      docs,
      "runbook must document that Stars payments are enabled for the bot",
    ).toMatch(
      /\bstars\b[\s\S]{0,100}\b(?:enabled?|turned\s+on|activated?)\b|\b(?:enabled?|turned\s+on)\b[\s\S]{0,100}\bstars\b/i,
    );
    expect(
      docs,
      "runbook must state that destination-chat messages are never deleted",
    ).toMatch(
      /\b(?:destination|delivery)[- ]chat\b[\s\S]{0,240}\b(?:never|not|must\s+not|do\s+not)\b[\s\S]{0,80}\bdelet(?:e|ed|ing)\b|\b(?:never|not|must\s+not|do\s+not)\b[\s\S]{0,80}\bdelet(?:e|ed|ing)\b[\s\S]{0,240}\b(?:destination|delivery)[- ]chat\b/i,
    );
  });
});
