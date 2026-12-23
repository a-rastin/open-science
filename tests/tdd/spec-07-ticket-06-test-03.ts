import { describe, expect, it } from "vitest";
import {
  healthcheckTestText,
  runComposeConfig,
} from "./spec-07-ticket-06-harness";
import { createTestWorld } from "./spec-03-ticket-01-harness";

describe("spec-07-ticket-06 health checks, startup ordering, and log rotation", () => {
  it("health-checks PostgreSQL with pg_isready and starts app only after a healthy database", () => {
    const config = runComposeConfig();
    const { app, db } = config.services;

    expect(
      healthcheckTestText(db),
      "db healthcheck must use pg_isready",
    ).toMatch(/pg_isready/);
    expect(
      app.depends_on?.db?.condition,
      "app must wait for the healthy db service",
    ).toBe("service_healthy");
  });

  it("probes the Manager login page from app and caddy without adding a public health route", async () => {
    const config = runComposeConfig();
    const { app, caddy } = config.services;

    const appHealthcheck = healthcheckTestText(app);
    const caddyHealthcheck = healthcheckTestText(caddy);
    expect(appHealthcheck).toContain("/manager/login");
    expect(caddyHealthcheck).toContain("/manager/login");
    expect(appHealthcheck, "app healthcheck must not target a public /health route").not.toMatch(/\/health\b|\/healthz\b/);
    expect(caddyHealthcheck, "caddy healthcheck must not target a public /health route").not.toMatch(/\/health\b|\/healthz\b/);

    const world = createTestWorld();
    const health = await world.app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode, "no public health route may be added").toBe(404);
    const login = await world.app.inject({ method: "GET", url: "/manager/login" });
    expect(login.statusCode).toBe(200);
  });

  it("rotates Docker JSON-file logs for every service with max-size and max-file", () => {
    const config = runComposeConfig();

    for (const serviceName of ["app", "db", "caddy"]) {
      const logging = config.services[serviceName]?.logging;
      expect(logging?.driver, serviceName + " must use json-file logging").toBe("json-file");
      const options = logging?.options ?? {};
      expect(
        String(options["max-size"] ?? ""),
        serviceName + " must set logging rotation max-size",
      ).toMatch(/^\d+[kKmMgG]?$/);
      expect(
        String(options["max-file"] ?? ""),
        serviceName + " must set logging rotation max-file",
      ).toMatch(/^[1-9]\d*$/);
    }
  });
});
