import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ROOT,
  collectOperatorDocs,
  git,
  parseEnvFileKeys,
} from "./spec-07-ticket-06-harness";

describe("spec-07-ticket-06 .env handling and documented smoke checks", () => {
  it("keeps .env uncommitted, gitignored, and aligned with .env.example", () => {
    const ignored = git(["check-ignore", "-q", ".env"]);
    expect(
      ignored.status,
      ".env must be ignored by git so secrets are not committed",
    ).toBe(0);

    const tracked = git(["ls-files", ".env"]);
    expect(tracked.status).toBe(0);
    expect(tracked.stdout.trim(), ".env must never be tracked in git").toBe("");

    const envExamplePath = join(ROOT, ".env.example");
    expect(existsSync(envExamplePath), ".env.example must be committed").toBe(true);
    const exampleKeys = parseEnvFileKeys(readFileSync(envExamplePath, "utf8"));
    expect(exampleKeys.length).toBeGreaterThan(0);

    const envPath = join(ROOT, ".env");
    if (existsSync(envPath)) {
      const envKeys = parseEnvFileKeys(readFileSync(envPath, "utf8"));
      expect(envKeys).toEqual(exampleKeys);
    }
  });

  it("documents HTTPS login smoke checks and confirms only ports 80/443 are public", () => {
    const docs = collectOperatorDocs();
    expect(
      docs.length,
      "operator documentation (for example README.md or docs/*.md) must describe deployment smoke checks",
    ).toBeGreaterThan(0);
    const combined = docs.map((doc) => doc.content).join("\n");

    expect(combined).toMatch(/smoke[- ]?(?:check|test)/i);
    expect(combined, "documented smoke checks must cover the HTTPS login page").toMatch(/https:\/\//i);
    expect(combined).toContain("/manager/login");
    expect(
      combined,
      "documented smoke checks must confirm that only ports 80 and 443 are exposed publicly",
    ).toMatch(/\b(?:only|just)\b[^\n]{0,80}(?:\b80\b[^\n]{0,30}\b443\b|\b443\b[^\n]{0,30}\b80\b)|\b80\s*\/\s*443\b/i);
    expect(
      combined,
      "documented smoke checks must confirm that database and app ports are not public/published",
    ).toMatch(/(?:no|not|never|without)\b[^\n]{0,120}\b(?:public|published|exposed)\b[^\n]{0,120}\b(?:db|database|postgres|app)\b|\b(?:db|database|postgres|app)\b[^\n]{0,120}\b(?:not|never|no)\b[^\n]{0,60}\b(?:public|published|exposed)\b/i);
    expect(
      combined,
      "operator documentation must describe copying .env.example to .env",
    ).toMatch(/\.env\.example/);
    expect(combined).toMatch(/\.env\b/);
  });
});
