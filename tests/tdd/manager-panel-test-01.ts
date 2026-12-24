import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { createTestWorld, header } from "./spec-03-ticket-02-harness";

it("allows the Manager login page stylesheet under its content security policy", async () => {
  const { app } = createTestWorld();
  const response = await app.inject({ method: "GET", url: "/manager/login" });
  const css = response.body.match(/<style>([\s\S]+?)<\/style>/)?.[1];
  expect(css).toBeTruthy();
  const hash = createHash("sha256").update(css!).digest("base64");
  expect(header(response, "content-security-policy")).toContain(`style-src 'sha256-${hash}'`);
});
