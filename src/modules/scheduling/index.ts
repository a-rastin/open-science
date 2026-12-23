export const MAINTENANCE_CLEANUP_KIND = "maintenance.cleanup";

const MAX_ATTEMPTS = 3;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export interface MaintenanceSchedulerClock {
  now(): Date;
}

export interface MaintenanceSchedulerJob {
  kind: string;
  dedupeKey: string;
  runAt: Date;
  payload: unknown;
  maxAttempts?: number;
  backoffMs?: number;
}

export interface MaintenanceSchedulerQueue {
  schedule(job: MaintenanceSchedulerJob): Promise<void>;
}

export interface MaintenanceCleanupRepository {
  deleteExpiredLoginChallenges(now: Date): Promise<number>;
  deleteExpiredManagerSessions(now: Date): Promise<number>;
  deleteFinishedJobsBefore(cutoff: Date): Promise<number>;
}

export interface MaintenanceSchedulerDependencies {
  clock: MaintenanceSchedulerClock;
  scheduler: MaintenanceSchedulerQueue;
  repository: MaintenanceCleanupRepository;
  logger?: {
    info?(event: string, fields?: Record<string, unknown>): void;
    warn?(event: string, fields?: Record<string, unknown>): void;
    error?(event: string, fields?: Record<string, unknown>): void;
  };
}

export interface MaintenanceScheduler {
  ensureScheduled(): Promise<void>;
  handleJob(job: { id?: string; kind?: string; dedupeKey?: string; payload?: unknown }): Promise<void>;
}

function utcDayStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function nextUtcDayStart(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1),
  );
}

function utcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function jobDayStart(job: { dedupeKey?: string }, fallback: Date): Date {
  const match = /^maintenance:(\d{4})-(\d{2})-(\d{2})$/.exec(job.dedupeKey ?? "");
  if (!match) return fallback;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return Number.isNaN(date.getTime()) ? fallback : date;
}

export function createMaintenanceScheduler({
  clock,
  scheduler,
  repository,
}: MaintenanceSchedulerDependencies): MaintenanceScheduler {
  async function scheduleDay(dayStart: Date): Promise<void> {
    await scheduler.schedule({
      kind: MAINTENANCE_CLEANUP_KIND,
      dedupeKey: `maintenance:${utcDateKey(dayStart)}`,
      runAt: dayStart,
      payload: {},
      maxAttempts: MAX_ATTEMPTS,
    });
  }

  return {
    async ensureScheduled() {
      await scheduleDay(utcDayStart(clock.now()));
    },

    async handleJob(job) {
      const now = clock.now();
      const day = jobDayStart(job, now);
      await scheduleDay(nextUtcDayStart(day));
      await repository.deleteExpiredLoginChallenges(now);
      await repository.deleteExpiredManagerSessions(now);
      await repository.deleteFinishedJobsBefore(
        new Date(now.getTime() - RETENTION_MS),
      );
    },
  };
}
