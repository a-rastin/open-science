import { describe, expect, it } from "vitest";
import { operatorRunbookText } from "./spec-07-ticket-08-harness";

describe("spec-07-ticket-08 runbook release flow", () => {
  it("documents backup, image build, one-off migrations, app recreation, and smoke checks", () => {
    const docs = operatorRunbookText();

    expect(
      docs,
      "release flow must back up PostgreSQL before upgrading",
    ).toMatch(
      /(?:back\s*up|backup)[\s\S]{0,160}\b(?:postgres(?:ql)?|database|db|ops\/backup\.sh|pg_dump)\b|\b(?:postgres(?:ql)?|ops\/backup\.sh|pg_dump)\b[\s\S]{0,160}(?:back\s*up|backup)/i,
    );
    expect(
      docs,
      "release flow must build the new app image",
    ).toMatch(
      /\b(?:docker\s+compose\s+build|build\s+(?:the\s+)?(?:new\s+)?(?:app\s+)?image|rebuild)\b/i,
    );
    expect(
      docs,
      "release flow must run migrations as a one-off step",
    ).toMatch(
      /\bone[- ]off\b[\s\S]{0,160}\bmigrat(?:e|ion|ions)?\b|\bmigrat(?:e|ion|ions)?\b[\s\S]{0,160}\bone[- ]off\b|\bdocker\s+compose\s+run\b[\s\S]{0,140}\bmigrat/i,
    );
    expect(
      docs,
      "release flow must recreate the app service",
    ).toMatch(
      /\bre-?create\b[\s\S]{0,100}\bapp\b|\bapp\b[\s\S]{0,100}\bre-?create\b/i,
    );
    expect(
      docs,
      "release smoke checks must verify the Manager login page",
    ).toMatch(/\/manager\/login|manager\s+login\s+page/i);
    expect(
      docs,
      "release smoke checks must verify Telegram webhook info",
    ).toMatch(/\bgetWebhookInfo\b|\bwebhook\s+info\b/i);
    expect(
      docs,
      "release smoke checks must verify one scheduler job tick",
    ).toMatch(
      /\bscheduler\b[\s\S]{0,160}\b(?:tick|job)\b|\b(?:tick|job)\b[\s\S]{0,160}\bscheduler\b/i,
    );
  });
});
