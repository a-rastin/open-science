import { describe, expect, it } from "vitest";
import {
  ROOT,
  parseEnvFileKeys,
  readComposeFile,
  runComposeConfig,
  serviceEnvironment,
  serviceNetworks,
  servicePorts,
  serviceVolumeMounts,
} from "./spec-07-ticket-06-harness";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("spec-07-ticket-06 single-VPS Compose topology", () => {
  it("validates with docker compose config and defines exactly app, db, and caddy", () => {
    const config = runComposeConfig();
    expect(Object.keys(config.services).sort()).toEqual(["app", "caddy", "db"]);
  });

  it("publishes only ports 80 and 443 on caddy and keeps app and db unpublished", () => {
    const config = runComposeConfig();
    const { app, db, caddy } = config.services;

    expect(caddy.image).toBe("caddy:2");
    expect(db.image).toBe("postgres:17-alpine");
    expect(app.build, "app service must build from the repository Dockerfile").toBeDefined();
    expect(String(app.build?.dockerfile ?? "")).toMatch(/Dockerfile/i);

    const published = Object.values(config.services).flatMap((service) =>
      servicePorts(service).map((port) => String(port.published)),
    );
    expect(
      published.sort(),
      "only Caddy ports 80 and 443 may be published to the host",
    ).toEqual(["443", "80"]);

    expect(servicePorts(app)).toEqual([]);
    expect(servicePorts(db)).toEqual([]);
    const caddyPublished = servicePorts(caddy).map((port) => String(port.published));
    expect(caddyPublished.sort()).toEqual(["443", "80"]);
  });

  it("keeps app and db on internal networks and shares the app network with caddy", () => {
    const config = runComposeConfig();
    const { app, db, caddy } = config.services;
    const internalNetworks = Object.entries(config.networks ?? {})
      .filter(([, value]: [string, any]) => value?.internal === true)
      .map(([name]) => name);

    expect(
      internalNetworks.length,
      "Compose must define an internal network",
    ).toBeGreaterThan(0);

    const appNetworks = serviceNetworks(app);
    const dbNetworks = serviceNetworks(db);
    const caddyNetworks = serviceNetworks(caddy);

    expect(appNetworks.length).toBeGreaterThan(0);
    expect(dbNetworks.length).toBeGreaterThan(0);
    for (const network of dbNetworks) {
      expect(
        internalNetworks,
        "db must only use internal networks, found " + network,
      ).toContain(network);
    }
    expect(
      appNetworks.some((network) => internalNetworks.includes(network)),
      "app must share an internal network with db",
    ).toBe(true);
    expect(
      caddyNetworks.some((network) => appNetworks.includes(network)),
      "caddy must share the internal network with app to reverse proxy it",
    ).toBe(true);
    expect(
      appNetworks.some((network) => !internalNetworks.includes(network)),
      "app must also have non-internal egress for Telegram Bot API calls",
    ).toBe(true);
  });

  it("keeps pgdata and caddy state in named volumes and gives app no durable host volume", () => {
    const config = runComposeConfig();
    const { app, db, caddy } = config.services;

    expect(Object.keys(config.volumes ?? {}).sort()).toEqual([
      "caddy_config",
      "caddy_data",
      "pgdata",
    ]);

    const dbMounts = serviceVolumeMounts(db);
    expect(
      dbMounts.some(
        (mount: any) =>
          mount.type === "volume" &&
          mount.source === "pgdata" &&
          String(mount.target).startsWith("/var/lib/postgresql"),
      ),
      "db must mount the pgdata named volume at the PostgreSQL data directory",
    ).toBe(true);

    const caddyMounts = serviceVolumeMounts(caddy);
    expect(
      caddyMounts.some(
        (mount: any) => mount.type === "volume" && mount.source === "caddy_data" && mount.target === "/data",
      ),
      "caddy must mount caddy_data at /data",
    ).toBe(true);
    expect(
      caddyMounts.some(
        (mount: any) => mount.type === "volume" && mount.source === "caddy_config" && mount.target === "/config",
      ),
      "caddy must mount caddy_config at /config",
    ).toBe(true);

    const durableAppMounts = serviceVolumeMounts(app).filter(
      (mount: any) => mount.type === "bind" || mount.type === "volume",
    );
    expect(
      durableAppMounts,
      "app must not have a durable host or named volume mount",
    ).toEqual([]);
  });

  it("passes the .env.example configuration into the app and keeps TEMP_DIR ephemeral", () => {
    const config = runComposeConfig();
    const app = config.services.app;
    const appEnv = serviceEnvironment(app);
    const envExample = readFileSync(join(ROOT, ".env.example"), "utf8");
    const exampleKeys = parseEnvFileKeys(envExample);

    for (const key of exampleKeys) {
      expect(
        appEnv,
        "app environment must include " + key + " from .env / .env.example",
      ).toHaveProperty(key);
    }
    expect(
      appEnv.TEMP_DIR,
      "app TEMP_DIR must point to an ephemeral container path under /tmp",
    ).toMatch(/^\/tmp\//);
    expect(
      readComposeFile(),
      "Compose configuration must read from the uncommitted .env file",
    ).toMatch(/\.env\b/);
  });
});
