import { join } from "node:path";
import type { AppConfig } from "./config";

const DEFAULT_HTTP_DRAIN_TIMEOUT_MS = 5_000;
const DEFAULT_SCHEDULER_SHUTDOWN_TIMEOUT_MS = 5_000;

export interface FileOperations {
  readdir(directory: string): Promise<string[]>;
  remove(targetPath: string): Promise<void>;
}

export interface HttpServerLifecycle {
  start(): Promise<void>;
  stopAccepting(): Promise<void>;
  drain(timeoutMs: number): Promise<void>;
}

export interface SchedulerLifecycle {
  start(): Promise<boolean>;
  shutdown(options?: { timeoutMs?: number }): Promise<void>;
}

export interface DatabasePoolLifecycle {
  close(): Promise<void>;
}

export interface AppLifecycleDependencies {
  config: Pick<AppConfig, "tempDir">;
  fileOperations: FileOperations;
  httpServer: HttpServerLifecycle;
  scheduler: SchedulerLifecycle;
  databasePool: DatabasePoolLifecycle;
  httpDrainTimeoutMs?: number;
  schedulerShutdownTimeoutMs?: number;
}

export interface AppLifecycle {
  start(): Promise<void>;
  shutdown(): Promise<void>;
}

export function createAppLifecycle({
  config,
  fileOperations,
  httpServer,
  scheduler,
  databasePool,
  httpDrainTimeoutMs = DEFAULT_HTTP_DRAIN_TIMEOUT_MS,
  schedulerShutdownTimeoutMs = DEFAULT_SCHEDULER_SHUTDOWN_TIMEOUT_MS,
}: AppLifecycleDependencies): AppLifecycle {
  async function cleanupTempDir(): Promise<void> {
    let entries: string[];
    try {
      entries = await fileOperations.readdir(config.tempDir);
    } catch (error) {
      if ((error as { code?: string }).code === "ENOENT") return;
      throw error;
    }
    await Promise.all(
      entries.map((entry) => fileOperations.remove(join(config.tempDir, entry))),
    );
  }

  return {
    async start() {
      await cleanupTempDir();
      await httpServer.start();
      await scheduler.start();
    },

    async shutdown() {
      await httpServer.stopAccepting();
      await httpServer.drain(httpDrainTimeoutMs);
      await scheduler.shutdown({ timeoutMs: schedulerShutdownTimeoutMs });
      await databasePool.close();
    },
  };
}
