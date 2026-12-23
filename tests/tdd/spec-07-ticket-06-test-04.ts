import { describe, expect, it } from "vitest";
import { readCaddyfile } from "./spec-07-ticket-06-harness";

function activeLines(source: string): string[] {
  return source
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, "").trimEnd())
    .filter((line) => line.trim() !== "");
}

describe("spec-07-ticket-06 Caddy automatic TLS and reverse proxy", () => {
  it("uses a configured domain with automatic HTTPS", () => {
    const source = readCaddyfile();
    const active = activeLines(source).join("\n");

    expect(active, "Caddy must not disable automatic HTTPS").not.toMatch(/auto_https\s+off/i);
    expect(active, "Caddy must not rely on internal/self-signed TLS").not.toMatch(/\btls\s+internal\b/i);
    expect(active, "Caddy site address must not be plain HTTP").not.toMatch(/^\s*http:\/\//mi);
    expect(
      active,
      "Caddyfile must define a domain site block for automatic TLS",
    ).toMatch(/^\s*(?:[a-z0-9-]+(?:\.[a-z0-9-]+)+|{\$\w+(?::[^}]*)?})(?::\d+)?\s*\{/mi);
  });

  it("reverse-proxies only to the app internal port", () => {
    const active = activeLines(readCaddyfile()).join("\n");
    const targets = Array.from(active.matchAll(/reverse_proxy\s+([^\s{]+)/gi)).map(
      (match) => match[1],
    );

    expect(targets.length, "Caddyfile must reverse proxy to the app").toBeGreaterThan(0);
    for (const target of targets) {
      expect(
        target.replace(/^https?:\/\//i, ""),
        "Caddy must proxy only to the app service on port 3000, not the database or another host",
      ).toBe("app:3000");
    }
  });
});
