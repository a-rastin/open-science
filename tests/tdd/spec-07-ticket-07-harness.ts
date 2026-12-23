import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";

export const ROOT = process.cwd();
export const BACKUP_SCRIPT_PATH = join(ROOT, "ops", "backup.sh");
export const CHECK_BACKUP_SCRIPT_PATH = join(ROOT, "ops", "check-backup.sh");

export const BACKUP_SECRETS = {
  databasePassword: "S07T07_DB_PASSWORD_SECRET",
  botToken: "123456789:S07T07_BOT_TOKEN_SECRET",
  webhookSecret: "S07T07_WEBHOOK_SECRET",
} as const;

export const BACKUP_DUMP_MARKER = "PGDMP-FAKE-CUSTOM-ARCHIVE";

export function requireScript(path: string, purpose: string): string {
  if (!existsSync(path)) {
    throw new Error(`${purpose} script must exist at ${relative(ROOT, path)}`);
  }
  return path;
}

export function backupScriptContent(): string {
  return readFileSync(
    requireScript(BACKUP_SCRIPT_PATH, "Host/ops daily backup"),
    "utf8",
  );
}

export function checkBackupScriptContent(): string {
  return readFileSync(
    requireScript(CHECK_BACKUP_SCRIPT_PATH, "Daily backup freshness check"),
    "utf8",
  );
}

const TEST_ENV_FILE = [
  "NODE_ENV=production",
  "PORT=3000",
  "POSTGRES_USER=open_science",
  `POSTGRES_PASSWORD=${BACKUP_SECRETS.databasePassword}`,
  "POSTGRES_DB=open_science",
  `DATABASE_URL=postgres://open_science:${BACKUP_SECRETS.databasePassword}@db:5432/open_science`,
  `TELEGRAM_BOT_TOKEN=${BACKUP_SECRETS.botToken}`,
  `TELEGRAM_WEBHOOK_SECRET=${BACKUP_SECRETS.webhookSecret}`,
  "TELEGRAM_MANAGER_CHAT_ID=900001",
  "TELEGRAM_DELIVERY_CHAT_ID=-100900002",
  "DASHBOARD_BASE_URL=https://manager.example.test",
  "SUPPORT_USERNAME=@example_support",
  "SUPPORT_EMAIL=support@example.com",
  "CHANNEL_URL=https://t.me/example_channel",
  "TEMP_DIR=/tmp/open-science",
  "LOG_LEVEL=info",
].join("\n") + "\n";

export interface ScriptWorkspace {
  root: string;
  binDir: string;
  backupDir: string;
  envFile: string;
  commandLog: string;
  cleanup: () => void;
}

function writeExecutable(path: string, content: string): void {
  writeFileSync(path, content, "utf8");
  chmodSync(path, 0o755);
}

export function createScriptWorkspace(): ScriptWorkspace {
  const root = mkdtempSync(join(tmpdir(), "open-science-spec07-t07-"));
  const opsDir = join(root, "ops");
  const binDir = join(root, "fake-bin");
  const backupDir = join(root, "host-backups");
  mkdirSync(opsDir, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  mkdirSync(backupDir, { recursive: true });

  for (const scriptPath of [BACKUP_SCRIPT_PATH, CHECK_BACKUP_SCRIPT_PATH]) {
    if (existsSync(scriptPath)) {
      const destination = join(opsDir, basename(scriptPath));
      copyFileSync(scriptPath, destination);
      chmodSync(destination, 0o755);
    }
  }

  const envFile = join(root, ".env");
  writeFileSync(envFile, TEST_ENV_FILE, "utf8");
  const commandLog = join(root, "command.log");
  writeFileSync(commandLog, "", "utf8");

  writeExecutable(
    join(binDir, "docker"),
    [
      "#!/bin/sh",
      `printf 'docker %s\\n' "$*" >> "${commandLog}"`,
      'case "$*" in',
      "  *pg_dump*)",
      '    if [ "${FAKE_DUMP_FAIL:-0}" = "1" ]; then',
      '      echo "fake-docker: pg_dump failed" >&2',
      "      exit 1",
      "    fi",
      `    printf '${BACKUP_DUMP_MARKER}\\n'`,
      "    ;;",
      "esac",
      "exit 0",
    ].join("\n") + "\n",
  );

  writeExecutable(
    join(binDir, "pg_dump"),
    [
      "#!/bin/sh",
      `printf 'pg_dump %s\\n' "$*" >> "${commandLog}"`,
      'if [ "${FAKE_DUMP_FAIL:-0}" = "1" ]; then',
      '  echo "fake-pg_dump: dump failed" >&2',
      "  exit 1",
      "fi",
      `printf "${BACKUP_DUMP_MARKER}\\n"`,
      "exit 0",
    ].join("\n") + "\n",
  );

  return {
    root,
    binDir,
    backupDir,
    envFile,
    commandLog,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

export function workspaceShellEnv(
  workspace: ScriptWorkspace,
  overrides: Record<string, string> = {},
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${workspace.binDir}:${process.env.PATH ?? ""}`,
    HOME: workspace.root,
    BACKUP_DIR: workspace.backupDir,
    ENV_FILE: workspace.envFile,
    FAKE_COMMAND_LOG: workspace.commandLog,
    ...Object.fromEntries(
      TEST_ENV_FILE.trim()
        .split("\n")
        .map((line) => {
          const index = line.indexOf("=");
          return [line.slice(0, index), line.slice(index + 1)];
        }),
    ),
    ...overrides,
  };
  return env;
}

export interface ScriptRunResult {
  status: number | null;
  stdout: string;
  stderr: string;
  output: string;
}

export function runWorkspaceScript(
  workspace: ScriptWorkspace,
  scriptName: "backup.sh" | "check-backup.sh",
  envOverrides: Record<string, string> = {},
): ScriptRunResult {
  const scriptPath = join(workspace.root, "ops", scriptName);
  if (!existsSync(scriptPath)) {
    throw new Error(`Missing copied script ${scriptName}`);
  }
  const result = spawnSync(scriptPath, [], {
    cwd: workspace.root,
    env: workspaceShellEnv(workspace, envOverrides),
    encoding: "utf8",
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    output: `${result.stdout ?? ""}\n${result.stderr ?? ""}`,
  };
}

export function readCommandLog(workspace: ScriptWorkspace): string {
  return readFileSync(workspace.commandLog, "utf8");
}

export interface WorkspaceFile {
  path: string;
  relativePath: string;
  content: Buffer;
}

export function listWorkspaceFiles(directory: string): WorkspaceFile[] {
  const files: WorkspaceFile[] = [];
  if (!existsSync(directory)) return files;
  for (const entry of readdirSync(directory)) {
    const fullPath = join(directory, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      files.push(...listWorkspaceFiles(fullPath));
    } else if (stats.isFile()) {
      files.push({
        path: fullPath,
        relativePath: relative(directory, fullPath),
        content: readFileSync(fullPath),
      });
    }
  }
  return files;
}

export function isDumpFile(file: WorkspaceFile): boolean {
  return file.content.toString("utf8").includes(BACKUP_DUMP_MARKER);
}

export function listBackupDumpFiles(workspace: ScriptWorkspace): WorkspaceFile[] {
  return listWorkspaceFiles(workspace.backupDir).filter(isDumpFile);
}

export function findSecretBackupFiles(workspace: ScriptWorkspace): WorkspaceFile[] {
  return listWorkspaceFiles(workspace.root).filter((file) => {
    if (file.path === workspace.envFile) return false;
    if (file.path === workspace.commandLog) return false;
    if (file.path.startsWith(workspace.binDir)) return false;
    if (file.path === join(workspace.root, "ops", "backup.sh")) return false;
    if (file.path === join(workspace.root, "ops", "check-backup.sh")) return false;
    if (isDumpFile(file)) return false;
    const content = file.content.toString("utf8");
    return (
      content.includes(BACKUP_SECRETS.databasePassword) &&
      (content.includes(BACKUP_SECRETS.botToken) ||
        content.includes(BACKUP_SECRETS.webhookSecret))
    );
  });
}

export function agedBackupName(name: string, daysOld = 20): string {
  const date = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000);
  const yyyy = date.getUTCFullYear().toString();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  if (/\d{4}-\d{2}-\d{2}/.test(name)) {
    return name.replace(/\d{4}-\d{2}-\d{2}/, `${yyyy}-${mm}-${dd}`);
  }
  if (/\d{8}/.test(name)) {
    return name.replace(/\d{8}/, `${yyyy}${mm}${dd}`);
  }
  if (/\d{10,}/.test(name)) {
    return name.replace(/\d{10,}/, String(Math.floor(date.getTime() / 1000)));
  }
  return `old-${name}`;
}

export function setFileAge(path: string, daysOld: number): void {
  const when = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000);
  utimesSync(path, when, when);
}

export function freshTimestamp(date = new Date()): string {
  const iso = date.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}
