import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, collectOperatorDocs } from "./spec-07-ticket-06-harness";

export function operatorRunbookText(): string {
  const docs = collectOperatorDocs();
  if (docs.length === 0) {
    throw new Error(
      "Operator runbook documentation must exist (for example README.md or docs/*.md)",
    );
  }
  return docs
    .map((doc) => readFileSync(join(ROOT, doc.path), "utf8"))
    .join("\n");
}
