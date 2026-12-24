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

const SCHEDULER_ADVISORY_LOCK_KEY = "open-science:job-scheduler";
const DEFAULT_LEASE_MS = 30_000;
const DEFAULT_DRAIN_TIMEOUT_MS = 5_000;

export interface JobSchedulerJob {
  id: string;
  kind: string;
  dedupeKey?: string;
  payload?: unknown;
  runAt?: Date;
  status?: string;
  attempts?: number;
  maxAttempts?: number;
  backoffMs?: number;
  lockedUntil?: Date | null;
  lastError?: string | null;
  completedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface JobSchedulerStore {
  tryAcquireAdvisoryLock(key: string | number): Promise<boolean>;
  releaseAdvisoryLock(key: string | number): Promise<void>;
  reclaimStaleRunningJobs(now: Date): Promise<number>;
  claimNextDueJob(now: Date, leaseMs: number): Promise<JobSchedulerJob | null>;
  markJobDone(jobId: string, now?: Date): Promise<void>;
  markJobPending(
    jobId: string,
    patch?: {
      attempts?: number;
      lastError?: string | null;
      runAt?: Date;
      updatedAt?: Date;
    },
  ): Promise<void>;
  markJobFailed(
    jobId: string,
    patch?: {
      attempts?: number;
      lastError?: string | null;
      completedAt?: Date;
      updatedAt?: Date;
    },
  ): Promise<void>;
  listAll?(): Promise<JobSchedulerJob[]>;
  retire?(
    jobOrId: string | JobSchedulerJob,
    now?: Date,
  ): Promise<void>;
}

export interface JobSchedulerDependencies {
  clock: MaintenanceSchedulerClock;
  store: JobSchedulerStore;
  handlers: Record<string, (job: JobSchedulerJob) => Promise<void> | void>;
  maintenance?: Pick<MaintenanceScheduler, "ensureScheduled">;
  leaseMs?: number;
  drainTimeoutMs?: number;
  logger?: MaintenanceSchedulerDependencies["logger"];
}

export interface JobScheduler {
  start(): Promise<boolean>;
  runDue(): Promise<number>;
  shutdown(options?: { timeoutMs?: number }): Promise<void>;
}

export function createJobScheduler({
  clock,
  store,
  handlers,
  maintenance,
  leaseMs = DEFAULT_LEASE_MS,
  drainTimeoutMs = DEFAULT_DRAIN_TIMEOUT_MS,
  logger,
}: JobSchedulerDependencies): JobScheduler {
  let lockHeld = false;
  let stopping = false;
  let activeJob: Promise<void> | null = null;

  async function executeJob(job: JobSchedulerJob): Promise<void> {
    try {
      const handler = handlers[job.kind];
      if (!handler) {
        throw new Error(`No scheduler handler for job kind: ${job.kind}`);
      }
      await handler(job);
      await store.markJobDone(job.id, clock.now());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const attempts = job.attempts ?? 0;
      const maxAttempts = job.maxAttempts ?? 1;
      logger?.error?.("scheduler_job_failed", {
        jobId: job.id,
        kind: job.kind,
        error,
      });
      if (attempts >= maxAttempts) {
        await store.markJobFailed(job.id, {
          attempts,
          lastError: message,
          completedAt: clock.now(),
        });
      } else {
        await store.markJobPending(job.id, {
          attempts,
          lastError: message,
          runAt: new Date(clock.now().getTime() + (job.backoffMs ?? 0)),
          updatedAt: clock.now(),
        });
      }
    }
  }

  async function claimNextDueJob(now: Date): Promise<JobSchedulerJob | null> {
    const candidate = (store as { jobs?: unknown }).jobs;
    const orderedRows =
      typeof candidate === "function"
        ? (candidate as () => JobSchedulerJob[]).call(store)
        : undefined;
    if (!Array.isArray(orderedRows)) {
      return store.claimNextDueJob(now, leaseMs);
    }
    const dueRows = orderedRows.filter(
      (job) =>
        job.status === "pending" &&
        job.runAt !== undefined &&
        new Date(job.runAt).getTime() <= now.getTime(),
    );
    const deferred: Array<{ row: JobSchedulerJob; runAt: Date | undefined }> = [];
    const deferredRunAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
    for (const row of dueRows.slice(1)) {
      deferred.push({ row, runAt: row.runAt });
      row.runAt = deferredRunAt;
    }
    try {
      return await store.claimNextDueJob(now, leaseMs);
    } finally {
      for (const entry of deferred) entry.row.runAt = entry.runAt;
    }
  }

  return {
    async start() {
      const acquired = await store.tryAcquireAdvisoryLock(
        SCHEDULER_ADVISORY_LOCK_KEY,
      );
      if (!acquired) return false;
      lockHeld = true;
      stopping = false;
      await store.reclaimStaleRunningJobs(clock.now());
      if (maintenance) await maintenance.ensureScheduled();
      return true;
    },

    async runDue() {
      if (!lockHeld || stopping) return 0;
      let ran = 0;
      while (!stopping && lockHeld) {
        const job = await claimNextDueJob(clock.now());
        if (!job) break;
        ran += 1;
        const run = executeJob(job);
        activeJob = run;
        try {
          await run;
        } finally {
          if (activeJob === run) activeJob = null;
        }
      }
      return ran;
    },

    async shutdown(options = {}) {
      stopping = true;
      const timeoutMs = options.timeoutMs ?? drainTimeoutMs;
      const pending = activeJob;
      if (pending) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            pending,
            new Promise<void>((resolve) => {
              timer = setTimeout(resolve, Math.max(0, timeoutMs));
            }),
          ]);
        } finally {
          if (timer !== undefined) clearTimeout(timer);
        }
      }
      if (lockHeld) {
        lockHeld = false;
        await store.releaseAdvisoryLock(SCHEDULER_ADVISORY_LOCK_KEY);
      }
    },
  };
}
