import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-07-ticket-08-harness";

describe("spec-07-ticket-08 runbook daily operations and incidents", () => {
  it("documents daily checks for backup freshness, container health, redacted log review, and the dashboard inbox", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "daily checks must verify backup freshness",
    ).toMatch(/fresh(?:ness)?\b[\s\S]{0,100}\bbackup|\bbackup\b[\s\S]{0,100}\bfresh|check-backup\.sh/i);
    expect(
      docs,
      "daily checks must verify container health",
    ).toMatch(/\bcontainers?\b[\s\S]{0,100}\b(?:health|healthy)\b|\b(?:health|healthy)\b[\s\S]{0,100}\bcontainers?\b/i);
    expect(docs, "daily checks must review failed jobs").toMatch(
      /\bfailed\s+jobs?\b/i,
    );
    expect(
      docs,
      "daily checks must review webhook 5xx responses",
    ).toMatch(
      /\bwebhook\b[\s\S]{0,180}\b5xx\b|\b5xx\b[\s\S]{0,180}\bwebhook\b/i,
    );
    expect(
      docs,
      "daily log review must keep secrets and personal data redacted",
    ).toMatch(/\bredact(?:ed|ion)?\b/i);
    expect(
      docs,
      "daily checks must use overdue Orders on the dashboard",
    ).toMatch(
      /\boverdue\b[\s\S]{0,120}\borders?\b|\borders?\b[\s\S]{0,120}\boverdue\b/i,
    );
    expect(
      docs,
      "daily checks must use overdue Revision Requests on the dashboard",
    ).toMatch(
      /\boverdue\b[\s\S]{0,120}\brevision\s+requests?\b|\brevision\s+requests?\b[\s\S]{0,120}\boverdue\b/i,
    );
    expect(
      docs,
      "the dashboard overdue list must be described as the Manager's daily inbox",
    ).toMatch(
      /\bdaily\s+inbox\b|\binbox\b[\s\S]{0,160}\bdaily\b|\bdaily\b[\s\S]{0,160}\binbox\b/i,
    );
    expect(
      docs,
      "daily operations must not rely on Manager Telegram event alerts",
    ).toMatch(
      /(?:no|without|instead\s+of|rather\s+than|not)[\s\S]{0,160}\btelegram\b[\s\S]{0,100}\b(?:event\s+)?(?:alerts?|notifications?)\b|\btelegram\b[\s\S]{0,100}\b(?:event\s+)?(?:alerts?|notifications?)\b[\s\S]{0,100}\b(?:not|disabled|removed|off)\b/i,
    );
  });

  it("documents all listed incident actions", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "incident actions must include sending a Manager login link",
    ).toMatch(
      /\b(?:send|issue|generate|create)\b[\s\S]{0,120}\bmanager\b[\s\S]{0,120}\blogin\s+link\b|\blogin\s+link\b[\s\S]{0,120}\bmanager\b/i,
    );
    expect(
      docs,
      "incident actions must inspect failed jobs with their last error via redacted logs/SQL",
    ).toMatch(/\blast[_\s]+error\b/i);
    expect(
      docs,
      "failed-job inspection must use SQL and redacted logs",
    ).toMatch(
      /\bsql\b[\s\S]{0,160}\bredact(?:ed|ion)?\b|\bredact(?:ed|ion)?\b[\s\S]{0,160}\bsql\b/i,
    );
    expect(
      docs,
      "incident actions must re-send payment messages",
    ).toMatch(
      /\bre-?send(?:ing)?\b[\s\S]{0,120}\bpayment\s+messages?\b|\bpayment\s+messages?\b[\s\S]{0,120}\bre-?send/i,
    );
    expect(
      docs,
      "incident actions must re-send the current Deliverable from the Customer bot",
    ).toMatch(
      /\bre-?send(?:ing)?\b[\s\S]{0,160}\b(?:current\s+)?deliverable\b|\b(?:current\s+)?deliverable\b[\s\S]{0,160}\bre-?send/i,
    );
    expect(docs, "incident actions must mention the Customer bot").toMatch(
      /\bcustomer\s+bot\b/i,
    );
    expect(
      docs,
      "incident actions must include re-uploading a corrected Deliverable version",
    ).toMatch(
      /\bre-?upload(?:ing)?\b[\s\S]{0,160}\bdeliverable\b|\bdeliverable\b[\s\S]{0,160}\bre-?upload/i,
    );
    expect(
      docs,
      "incident actions must include an explicit refund from the Payment view",
    ).toMatch(
      /\bexplicit(?:ly)?\b[\s\S]{0,120}\brefund\b|\brefund\b[\s\S]{0,120}\bexplicit(?:ly)?\b/i,
    );
    expect(
      docs,
      "refunds must be performed from the Payment view",
    ).toMatch(
      /\bpayment\s+view\b|\bpayment\b[\s\S]{0,120}\brefund\b/i,
    );
    expect(
      docs,
      "incident actions must rotate the bot token and webhook secret together",
    ).toMatch(
      /\brotat(?:e|ing|ion)\b[\s\S]{0,220}\bbot\s+token\b[\s\S]{0,160}\bwebhook\s+secret\b|\brotat(?:e|ing|ion)\b[\s\S]{0,220}\bwebhook\s+secret\b[\s\S]{0,160}\bbot\s+token\b/i,
    );
    expect(
      docs,
      "token/secret rotation must re-register the Telegram webhook",
    ).toMatch(
      /\bre-?regist(?:er|ration|ering)\b[\s\S]{0,160}\bwebhook\b|\bwebhook\b[\s\S]{0,160}\bre-?regist(?:er|ration|ering)\b|set-webhook\.js/i,
    );
    expect(
      docs,
      "incident actions must revoke dashboard sessions by deleting session rows",
    ).toMatch(
      /\brevok(?:e|ing|ed)\b[\s\S]{0,160}\bsessions?\b|\bsessions?\b[\s\S]{0,160}\brevok(?:e|ing|ed)\b/i,
    );
    expect(
      docs,
      "session revocation must delete session rows",
    ).toMatch(
      /\b(?:delet(?:e|ing)|remov(?:e|ing))\b[\s\S]{0,140}\bsessions?\b|\bsessions?\s+rows?\b|\bdelete\s+from\s+[`"']?sessions?/i,
    );
  });
});
