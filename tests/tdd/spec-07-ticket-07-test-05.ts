import { describe, expect, it } from "vitest";
import { collectOperatorDocs } from "./spec-07-ticket-06-harness";

function operatorDocsText(): string {
  const docs = collectOperatorDocs();
  expect(
    docs.length,
    "operator documentation must exist (for example README.md or docs/*.md)",
  ).toBeGreaterThan(0);
  return docs.map((doc) => doc.content).join("\n");
}

describe("spec-07-ticket-07 restore procedure and recovery expectations", () => {
  it("documents stopping app, restoring into a fresh database with pg_restore, migrating, starting app, and verifying access", () => {
    const docs = operatorDocsText();

    expect(
      docs,
      "restore procedure must stop the app service before restoring",
    ).toMatch(/(?:docker\s+compose\s+)?stop[^\n]{0,80}\bapp\b/i);
    expect(docs, "restore procedure must use pg_restore").toMatch(/pg_restore/);
    expect(
      docs,
      "restore procedure must restore into a fresh database",
    ).toMatch(/\b(?:fresh|new)\s+database\b|\b(?:create|recreate)\s+database\b|createdb/i);
    expect(
      docs,
      "restore procedure must apply migrations if needed",
    ).toMatch(/migrat(?:e|ion|ions)|dist\/ops\/migrate\.js/i);
    expect(
      docs,
      "restore procedure must start the app again",
    ).toMatch(/(?:docker\s+compose\s+)?(?:up[^\n]{0,40}\bapp\b|start[^\n]{0,80}\bapp\b)/i);
    expect(
      docs,
      "restore verification must check the Manager login page",
    ).toMatch(/\/manager\/login|Manager\s+login\s+page/i);
    expect(
      docs,
      "restore verification must check webhook secret rejection and acceptance",
    ).toMatch(/webhook[\s\S]{0,300}secret|secret[\s\S]{0,300}webhook/i);
    expect(
      docs,
      "restore verification must check rejection with an invalid/missing webhook secret",
    ).toMatch(/\b(?:reject(?:s|ed|ion|ing)?|invalid|missing|wrong)\b[\s\S]{0,180}(?:secret|webhook)|(?:secret|webhook)[\s\S]{0,180}\b(?:reject(?:s|ed|ion|ing)?|invalid|missing|wrong)\b/i);
    expect(
      docs,
      "restore verification must check acceptance with the configured webhook secret",
    ).toMatch(/\b(?:accept(?:s|ed|ance)?|valid|configured|correct)\b[\s\S]{0,180}(?:secret|webhook)|(?:secret|webhook)[\s\S]{0,180}\b(?:accept(?:s|ed|ance)?|valid|configured|correct)\b/i);
    expect(
      docs,
      "restore verification must check a dashboard list",
    ).toMatch(/dashboard[\s\S]{0,120}\blist\b|\blist\b[\s\S]{0,120}dashboard/i);
  });

  it("documents RPO, RTO, Telegram file durability, and temporary-file backup exclusions", () => {
    const docs = operatorDocsText();

    expect(
      docs,
      "documentation must state RPO is at most 24 hours / the backup interval",
    ).toMatch(/\bRPO\b[\s\S]{0,200}(?:24\s*(?:h|hours?)|≤\s*24|at most the backup interval)/i);
    expect(
      docs,
      "documentation must state RTO is under 1 hour for a small shop",
    ).toMatch(/\bRTO\b[\s\S]{0,200}(?:<\s*1\s*(?:h|hour)|under\s+(?:1|one)\s+hour|less\s+than\s+(?:1|one)\s+hour)/i);
    expect(
      docs,
      "documentation must state Telegram file bytes are not backed up",
    ).toMatch(/Telegram[\s\S]{0,200}(?:file\s+bytes|files?)[\s\S]{0,160}(?:not|never|aren't|are not)[\s\S]{0,40}back(?:ed)?\s*up/i);
    expect(
      docs,
      "documentation must state destination-chat messages are never deleted",
    ).toMatch(/destination[- ]chat[\s\S]{0,220}(?:never|not)[\s\S]{0,60}delet|(?:never|not)[\s\S]{0,60}delet[\s\S]{0,160}destination[- ]chat/i);
    expect(
      docs,
      "documentation must state temporary files are never backed up",
    ).toMatch(/(?:temporary|temp(?:orary)?)\s+files?[\s\S]{0,120}(?:never|not)[\s\S]{0,40}back(?:ed)?\s*up/i);
  });
});
