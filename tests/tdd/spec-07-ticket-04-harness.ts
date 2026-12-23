import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfig, type AppConfig } from "../../src/app/config";
import { VALID_ENV } from "./spec-03-ticket-01-harness";
import {
  FIXED_NOW,
  MAINTENANCE_KIND,
  FakeMaintenanceRepository,
  createClock,
  createMaintenanceSchedulerFactory,
  loadSchedulingModule,
} from "./spec-07-ticket-03-harness";

export { FIXED_NOW, MAINTENANCE_KIND };

const createdWorkspaces: string[] = [];

export function makeWorkspace() {
  const root = mkdtempSync(join(tmpdir(), "open-science-spec07-t04-"));
  createdWorkspaces.push(root);
  const tempDir = join(root, "tmp");
  const durableDir = join(root, "durable");
  mkdirSync(tempDir, { recursive: true });
  mkdirSync(durableDir, { recursive: true });
  return { root, tempDir, durableDir };
}

export function cleanupCreatedTempDirs(): void {
  while (createdWorkspaces.length > 0) {
    const root = createdWorkspaces.pop()!;
    rmSync(root, { recursive: true, force: true });
  }
}

export function configForTempDir(tempDir: string): AppConfig {
  return parseConfig({ ...VALID_ENV, TEMP_DIR: tempDir });
}

// Injected file-operations seam used by startup cleanup. It records calls and
// performs the real filesystem work against the test workspace.
export function createFileOperations(events: string[] = []) {
  const removedPaths: string[] = [];
  const readdirCalls: string[] = [];
  return {
    removedPaths,
    readdirCalls,
    async readdir(directory: string): Promise<string[]> {
      readdirCalls.push(directory);
      events.push(`file:readdir:${directory}`);
      return readdirSync(directory);
    },
    async remove(targetPath: string): Promise<void> {
      removedPaths.push(targetPath);
      events.push(`file:remove:${targetPath}`);
      rmSync(targetPath, { recursive: true, force: true });
    },
  };
}

export class FakeHttpServer {
  events: string[];
  accepting = false;
  startCalls = 0;
  stopAcceptingCalls = 0;
  drainCalls: number[] = [];
  inFlight: Promise<void> | null = null;

  constructor(events: string[] = []) {
    this.events = events;
  }

  async start(): Promise<void> {
    this.startCalls += 1;
    this.accepting = true;
    this.events.push("http:start");
  }

  async stopAccepting(): Promise<void> {
    this.stopAcceptingCalls += 1;
    this.accepting = false;
    this.events.push("http:stop-accepting");
  }

  async drain(timeoutMs: number): Promise<void> {
    this.drainCalls.push(timeoutMs);
    this.events.push(`http:drain:${timeoutMs}`);
    if (this.inFlight) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const timer = setTimeout(finish, Math.max(0, timeoutMs));
        this.inFlight!.then(() => {
          clearTimeout(timer);
          finish();
        });
      });
    }
    this.events.push(`http:drain-complete:${timeoutMs}`);
  }
}

export class FakeDatabasePool {
  events: string[];
  closed = false;
  closeCalls = 0;

  constructor(events: string[] = []) {
    this.events = events;
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
    this.closed = true;
    this.events.push("pool:close");
  }
}

// Fake database boundary for scheduler recovery/lock tests. Table rows live in
// the same in-memory maintenance repository used by ticket-03.
export class FakeSchedulerDatabase {
  repository = new FakeMaintenanceRepository();
  advisoryLocks = new Map<string, string>();
  lockAttempts: Array<{ ownerId: string; key: string }> = [];
  events: string[];
  clock: ReturnType<typeof createClock>;
  private jobSeq = 0;

  constructor(clock: ReturnType<typeof createClock>, events: string[] = []) {
    this.clock = clock;
    this.events = events;
  }

  seedJob(job: Record<string, any> = {}) {
    this.jobSeq += 1;
    const now = this.clock.now();
    const id = job.id ?? `seed-job-${this.jobSeq}`;
    const row = {
      id,
      kind: job.kind ?? "test.resume",
      dedupeKey: job.dedupeKey ?? `seed:${id}`,
      payload: structuredClone(job.payload ?? {}),
      runAt: new Date(job.runAt ?? now),
      status: job.status ?? "pending",
      attempts: job.attempts ?? 0,
      maxAttempts: job.maxAttempts ?? 3,
      backoffMs: job.backoffMs ?? 0,
      lockedUntil: job.lockedUntil ? new Date(job.lockedUntil) : null,
      lastError: job.lastError ?? null,
      createdAt: new Date(job.createdAt ?? now),
      updatedAt: new Date(job.updatedAt ?? now),
      completedAt: job.completedAt ? new Date(job.completedAt) : null,
    };
    this.repository.jobs.push(row);
    return row;
  }

  seedChallenge(challenge: Record<string, any>) {
    const row = structuredClone(challenge);
    this.repository.challenges.push(row);
    return row;
  }

  seedSession(session: Record<string, any>) {
    const row = structuredClone(session);
    this.repository.sessions.push(row);
    return row;
  }

  async schedule(job: Record<string, any>): Promise<void> {
    if (
      this.repository.jobs.some(
        (existing) => existing.dedupeKey === job.dedupeKey,
      )
    ) {
      return;
    }
    this.jobSeq += 1;
    const now = this.clock.now();
    this.repository.jobs.push({
      id: job.id ?? `scheduled-job-${this.jobSeq}`,
      kind: job.kind,
      dedupeKey: job.dedupeKey,
      payload: structuredClone(job.payload ?? {}),
      runAt: new Date(job.runAt ?? now),
      status: "pending",
      attempts: 0,
      maxAttempts: job.maxAttempts ?? 1,
      backoffMs: job.backoffMs ?? 0,
      lockedUntil: null,
      lastError: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
      completedAt: null,
    });
  }

  createStore(ownerId: string): FakeSchedulerStore {
    return new FakeSchedulerStore(this, ownerId);
  }
}

// Fake database-session adapter at the scheduler persistence seam. It only
// models rows, leases, and PostgreSQL session advisory locks; scheduling logic
// itself lives in the production scheduler module.
export class FakeSchedulerStore {
  db: FakeSchedulerDatabase;
  ownerId: string;

  constructor(db: FakeSchedulerDatabase, ownerId: string) {
    this.db = db;
    this.ownerId = ownerId;
  }

  private jobs() {
    return this.db.repository.jobs;
  }

  private requireJob(jobId: string) {
    const job = this.jobs().find((row) => row.id === jobId);
    if (!job) throw new Error(`Scheduler job not found: ${jobId}`);
    return job;
  }

  async tryAcquireAdvisoryLock(key: string | number): Promise<boolean> {
    const normalized = String(key);
    this.db.lockAttempts.push({ ownerId: this.ownerId, key: normalized });
    if (this.db.advisoryLocks.has(normalized)) return false;
    this.db.advisoryLocks.set(normalized, this.ownerId);
    this.db.events.push(`lock:acquire:${this.ownerId}`);
    return true;
  }

  async releaseAdvisoryLock(key: string | number): Promise<void> {
    const normalized = String(key);
    if (this.db.advisoryLocks.get(normalized) !== this.ownerId) return;
    this.db.advisoryLocks.delete(normalized);
    this.db.events.push(`lock:release:${this.ownerId}`);
  }

  async reclaimStaleRunningJobs(now: Date): Promise<number> {
    let count = 0;
    for (const job of this.jobs()) {
      if (job.status !== "running") continue;
      const lockedUntilMs = job.lockedUntil
        ? new Date(job.lockedUntil).getTime()
        : null;
      if (lockedUntilMs === null || lockedUntilMs <= now.getTime()) {
        job.status = "pending";
        job.lockedUntil = null;
        job.updatedAt = new Date(now);
        count += 1;
      }
    }
    return count;
  }

  async claimNextDueJob(now: Date, leaseMs: number): Promise<any | null> {
    const nowMs = now.getTime();
    const due = this.jobs()
      .filter(
        (job) =>
          job.status === "pending" &&
          new Date(job.runAt).getTime() <= nowMs,
      )
      .sort(
        (left, right) =>
          new Date(left.runAt).getTime() - new Date(right.runAt).getTime() ||
          String(left.id).localeCompare(String(right.id)),
      );
    const job = due[0];
    if (!job) return null;
    job.status = "running";
    job.attempts += 1;
    job.lockedUntil = new Date(nowMs + leaseMs);
    job.updatedAt = new Date(nowMs);
    return structuredClone(job);
  }

  async markJobDone(
    jobId: string,
    now: Date = this.db.clock.now(),
  ): Promise<void> {
    const job = this.requireJob(jobId);
    job.status = "done";
    job.lastError = null;
    job.completedAt = new Date(now);
    job.updatedAt = new Date(now);
    job.lockedUntil = null;
  }

  async markJobPending(jobId: string, patch: Record<string, any> = {}): Promise<void> {
    const job = this.requireJob(jobId);
    job.status = "pending";
    if (patch.attempts !== undefined) job.attempts = patch.attempts;
    job.lastError = patch.lastError ?? null;
    if (patch.runAt !== undefined) job.runAt = new Date(patch.runAt);
    job.lockedUntil = null;
    job.updatedAt = new Date(patch.updatedAt ?? this.db.clock.now());
  }

  async markJobFailed(jobId: string, patch: Record<string, any> = {}): Promise<void> {
    const job = this.requireJob(jobId);
    job.status = "failed";
    if (patch.attempts !== undefined) job.attempts = patch.attempts;
    job.lastError = patch.lastError ?? null;
    job.completedAt = new Date(patch.completedAt ?? this.db.clock.now());
    job.updatedAt = new Date(patch.updatedAt ?? this.db.clock.now());
    job.lockedUntil = null;
  }

  async schedule(job: Record<string, any>): Promise<void> {
    await this.db.schedule(job);
  }

  async deleteExpiredLoginChallenges(now: Date): Promise<number> {
    return this.db.repository.deleteExpiredLoginChallenges(now);
  }

  async deleteExpiredManagerSessions(now: Date): Promise<number> {
    return this.db.repository.deleteExpiredManagerSessions(now);
  }

  async deleteFinishedJobsBefore(cutoff: Date): Promise<number> {
    return this.db.repository.deleteFinishedJobsBefore(cutoff);
  }
}

// Expected worker contract:
// - start(): acquires the advisory lock (returns false when another worker
//   holds it), reclaims stale running jobs whose lease expired, and calls
//   maintenance.ensureScheduled(); it does not claim/run jobs itself.
// - runDue(): claims and executes due jobs one at a time, returning the count.
// - shutdown({ timeoutMs? }): stops claiming, waits boundedly for the active
//   job, then releases the advisory lock.
export async function loadJobSchedulerFactory(): Promise<(deps: any) => any> {
  const scheduling = await loadSchedulingModule();
  const factory = scheduling.createJobScheduler;
  if (typeof factory !== "function") {
    throw new Error(
      "src/modules/scheduling/index.ts must export createJobScheduler({ clock, store, handlers, maintenance?, leaseMs?, drainTimeoutMs? })",
    );
  }
  return factory;
}

export async function loadAppLifecycleFactory(): Promise<(deps: any) => any> {
  let lifecycleModule: any;
  try {
    lifecycleModule = await import("../../src/app/lifecycle");
  } catch (error) {
    throw new Error(
      `Application lifecycle module is not implemented at src/app/lifecycle.ts: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  const factory = lifecycleModule.createAppLifecycle;
  if (typeof factory !== "function") {
    throw new Error(
      "src/app/lifecycle.ts must export createAppLifecycle({ config, fileOperations, httpServer, scheduler, databasePool, httpDrainTimeoutMs?, schedulerShutdownTimeoutMs? }) returning { start(), shutdown() }",
    );
  }
  return factory;
}

export interface SchedulerHarnessOptions {
  initialNow?: Date;
  events?: string[];
  jobs?: Array<Record<string, any>>;
  challenges?: Array<Record<string, any>>;
  sessions?: Array<Record<string, any>>;
  handlers?: Record<string, (job: any) => Promise<void> | void>;
  leaseMs?: number;
  drainTimeoutMs?: number;
}

export async function createSchedulerHarness(
  harnessOptions: SchedulerHarnessOptions = {},
) {
  const scheduling = await loadSchedulingModule();
  const factory = await loadJobSchedulerFactory();
  const clock = createClock(harnessOptions.initialNow ?? FIXED_NOW);
  const events = harnessOptions.events ?? [];
  const db = new FakeSchedulerDatabase(clock, events);

  for (const job of harnessOptions.jobs ?? []) db.seedJob(job);
  for (const challenge of harnessOptions.challenges ?? []) {
    db.seedChallenge(challenge);
  }
  for (const session of harnessOptions.sessions ?? []) {
    db.seedSession(session);
  }

  const maintenance = createMaintenanceSchedulerFactory(scheduling)({
    clock,
    scheduler: { schedule: (job: any) => db.schedule(job) },
    repository: db.repository,
    logger: undefined,
  });

  const calls: Array<{ jobId: string; kind: string; payload: any }> = [];
  const baseHandlers: Record<string, (job: any) => Promise<void> | void> = {
    [MAINTENANCE_KIND]: (job) => maintenance.handleJob(job),
    "test.recover": async () => undefined,
    "test.resume": async () => undefined,
    "test.active": async () => undefined,
    "test.stuck": async () => undefined,
    ...(harnessOptions.handlers ?? {}),
  };

  function makeHandlers(
    extra: Record<string, (job: any) => Promise<void> | void> = {},
  ) {
    const table = { ...baseHandlers, ...extra };
    const wrapped: Record<string, (job: any) => Promise<void>> = {};
    for (const [kind, handler] of Object.entries(table)) {
      wrapped[kind] = async (job: any) => {
        calls.push({
          jobId: job.id,
          kind: job.kind,
          payload: structuredClone(job.payload ?? null),
        });
        await handler(job);
      };
    }
    return wrapped;
  }

  let workerCount = 0;
  function createWorker(
    workerOptions: {
      ownerId?: string;
      handlers?: Record<string, (job: any) => Promise<void> | void>;
      leaseMs?: number;
      drainTimeoutMs?: number;
    } = {},
  ) {
    workerCount += 1;
    const ownerId = workerOptions.ownerId ?? `worker-${workerCount}`;
    const store = db.createStore(ownerId);
    return factory({
      clock,
      store,
      handlers: makeHandlers(workerOptions.handlers),
      maintenance,
      leaseMs:
        workerOptions.leaseMs ?? harnessOptions.leaseMs ?? 30_000,
      drainTimeoutMs:
        workerOptions.drainTimeoutMs ?? harnessOptions.drainTimeoutMs ?? 500,
      logger: undefined,
    });
  }

  return {
    scheduling,
    factory,
    clock,
    events,
    db,
    maintenance,
    calls,
    createWorker,
    seedJob: (job: Record<string, any>) => db.seedJob(job),
  };
}

export function jobById(db: FakeSchedulerDatabase, jobId: string) {
  const job = db.repository.jobs.find((row) => row.id === jobId);
  if (!job) throw new Error(`No job with id ${jobId}`);
  return job;
}
