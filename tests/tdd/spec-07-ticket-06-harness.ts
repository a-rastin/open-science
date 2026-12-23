import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";

export const ROOT = process.cwd();

export const COMPOSE_FILE_CANDIDATES = [
  "docker-compose.yml",
  "docker-compose.yaml",
  "compose.yaml",
  "compose.yml",
] as const;

export const PRODUCTION_INSTALL_PATTERN =
  /npm\s+(?:ci|install)[^\n]*(?:--omit[=\s]+dev|--production)|npm\s+prune[^\n]*(?:--omit[=\s]+dev|--production)/i;

export const BUILD_COMPILE_PATTERN = /(?:npm\s+run\s+build|npx\s+tsc|\btsc\b)/i;

export function readDockerfile(): string {
  const path = join(ROOT, "Dockerfile");
  if (!existsSync(path)) {
    throw new Error("Dockerfile must exist at the repository root");
  }
  return readFileSync(path, "utf8");
}

export function readCaddyfile(): string {
  const path = join(ROOT, "Caddyfile");
  if (!existsSync(path)) {
    throw new Error("Caddyfile must exist at the repository root");
  }
  return readFileSync(path, "utf8");
}

export function findComposeFile(): string {
  for (const candidate of COMPOSE_FILE_CANDIDATES) {
    const path = join(ROOT, candidate);
    if (existsSync(path)) return path;
  }
  throw new Error(
    `Compose file not found. Expected one of ${COMPOSE_FILE_CANDIDATES.join(", ")} at the repository root`,
  );
}

export function readComposeFile(): string {
  return readFileSync(findComposeFile(), "utf8");
}

export interface DockerStage {
  index: number;
  from: string;
  alias?: string;
  lines: string[];
  body: string;
}

function unfoldDockerfileLines(source: string): string[] {
  const logical: string[] = [];
  let current = "";
  for (const raw of source.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (current === "" && trimmed.startsWith("#")) continue;
    if (current === "" && trimmed === "") continue;
    const continued = /\\\s*$/.test(raw);
    const piece = continued ? raw.replace(/\\\s*$/, "") : raw;
    current = current === "" ? piece : `${current} ${piece.trim()}`;
    if (!continued) {
      logical.push(current);
      current = "";
    }
  }
  if (current !== "") logical.push(current);
  return logical;
}

export function parseDockerfileStages(source: string): DockerStage[] {
  const stages: DockerStage[] = [];
  let current: { from: string; alias?: string; lines: string[] } | null = null;
  for (const line of unfoldDockerfileLines(source)) {
    const fromMatch = /^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?\s*$/i.exec(
      line.trim(),
    );
    if (fromMatch) {
      if (current) {
        stages.push({
          index: stages.length,
          from: current.from,
          alias: current.alias,
          lines: current.lines,
          body: current.lines.join("\n"),
        });
      }
      current = {
        from: fromMatch[1].toLowerCase(),
        alias: fromMatch[2],
        lines: [],
      };
      continue;
    }
    if (current) current.lines.push(line.trim());
  }
  if (current) {
    stages.push({
      index: stages.length,
      from: current.from,
      alias: current.alias,
      lines: current.lines,
      body: current.lines.join("\n"),
    });
  }
  return stages;
}

export function activeStageLines(stage: DockerStage): string[] {
  return stage.lines.filter(
    (line) => line !== "" && !line.trimStart().startsWith("#"),
  );
}

export function resolveStageReference(
  stages: DockerStage[],
  reference: string,
): DockerStage | undefined {
  if (/^\d+$/.test(reference)) return stages[Number(reference)];
  return stages.find(
    (stage) => stage.alias?.toLowerCase() === reference.toLowerCase(),
  );
}

export function parseEnvFileKeys(source: string): string[] {
  const keys: string[] = [];
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Z][A-Z0-9_]*)=/.exec(line);
    if (match) keys.push(match[1]);
  }
  return keys;
}

export function parseEnvFile(source: string): Record<string, string> {
  const entries: Record<string, string> = {};
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    entries[match[1]] = value;
  }
  return entries;
}

export interface ComposeConfig {
  name?: string;
  services: Record<string, any>;
  networks?: Record<string, any>;
  volumes?: Record<string, any>;
  [key: string]: any;
}

export function runComposeConfig(): ComposeConfig {
  const composePath = findComposeFile();
  const workspace = mkdtempSync(join(tmpdir(), "open-science-spec07-t06-compose-"));
  try {
    const composeName = basename(composePath);
    copyFileSync(composePath, join(workspace, composeName));
    const envExample = join(ROOT, ".env.example");
    if (existsSync(envExample)) {
      copyFileSync(envExample, join(workspace, ".env"));
    }
    for (const file of ["Dockerfile", "Caddyfile", ".dockerignore"]) {
      const source = join(ROOT, file);
      if (existsSync(source)) copyFileSync(source, join(workspace, file));
    }
    const output = execFileSync(
      "docker",
      ["compose", "-f", composeName, "config", "--format", "json"],
      {
        cwd: workspace,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, DOCKER_CLI_HINTS: "false" },
      },
    );
    return JSON.parse(output) as ComposeConfig;
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string; message?: string };
    const details = [failure.stderr, failure.stdout]
      .filter((part) => part && String(part).trim() !== "")
      .join("\n");
    throw new Error(
      `docker compose config failed to validate the stack: ${
        details || failure.message || String(error)
      }`,
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

export function serviceNetworks(service: any): string[] {
  const networks = service?.networks;
  if (!networks) return [];
  if (Array.isArray(networks)) return networks.map(String);
  if (typeof networks === "object") return Object.keys(networks);
  return [];
}

export function serviceVolumeMounts(service: any): any[] {
  const volumes = service?.volumes;
  if (!Array.isArray(volumes)) return [];
  return volumes;
}

export function servicePorts(service: any): any[] {
  const ports = service?.ports;
  if (!Array.isArray(ports)) return [];
  return ports;
}

export function healthcheckTestText(service: any): string {
  const test = service?.healthcheck?.test;
  if (Array.isArray(test)) return test.map(String).join(" ");
  if (typeof test === "string") return test;
  return "";
}

export function serviceEnvironment(service: any): Record<string, string> {
  const environment = service?.environment;
  if (!environment) return {};
  if (Array.isArray(environment)) {
    const result: Record<string, string> = {};
    for (const item of environment) {
      const text = String(item);
      const eq = text.indexOf("=");
      if (eq === -1) result[text] = "";
      else result[text.slice(0, eq)] = text.slice(eq + 1);
    }
    return result;
  }
  if (typeof environment === "object") {
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(environment)) {
      result[key] = value === null || value === undefined ? "" : String(value);
    }
    return result;
  }
  return {};
}

const DOC_FILE_EXTENSIONS = [".md", ".markdown", ".txt"];
const DOC_SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dev",
  ".opencode",
  ".openidea",
  "tests",
  "src",
]);

function collectDocFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(directory)) {
    if (DOC_SKIP_DIRS.has(entry)) continue;
    const fullPath = join(directory, entry);
    let stats;
    try {
      stats = statSync(fullPath);
    } catch {
      continue;
    }
    if (stats.isDirectory()) {
      results.push(...collectDocFiles(fullPath));
    } else if (
      DOC_FILE_EXTENSIONS.some((extension) => entry.toLowerCase().endsWith(extension)) &&
      entry.toLowerCase() !== "license" &&
      entry.toLowerCase() !== "license.txt" &&
      entry.toLowerCase() !== "agents.md" &&
      !entry.toLowerCase().startsWith("notice")
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

export function collectOperatorDocs(): Array<{ path: string; content: string }> {
  return collectDocFiles(ROOT).map((path) => ({
    path: relative(ROOT, path),
    content: readFileSync(path, "utf8"),
  }));
}

export function git(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}
