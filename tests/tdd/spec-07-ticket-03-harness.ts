import { expect } from "vitest";

const SCHEDULING_MODULE_PATH = "../../src/modules/scheduling/index";

export const FIXED_NOW = new Date("2026-06-20T08:30:00.000Z");
export const ONE_DAY_MS = 24 * 60 * 60 * 1000;
export const MAINTENANCE_KIND = "maintenance.cleanup";

export async function loadSchedulingModule(): Promise<any> {
  try {
    return await import(SCHEDULING_MODULE_PATH);
  } catch (error) {
    throw new Error(
      `Scheduling module is not implemented at src/modules/scheduling/index.ts: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export function createMaintenanceSchedulerFactory(scheduling: any): (deps: any) => any {
  const factory = scheduling.createMaintenanceScheduler;
  if (typeof factory !== "function") {
    throw new Error(
      "src/modules/scheduling/index.ts must export createMaintenanceScheduler({ clock, scheduler, repository, logger? })",
    );
  }
  return factory;
}

export function createClock(initial: Date) {
  let now = new Date(initial.getTime());
  return {
    now: () => new Date(now.getTime()),
    set(value: Date) {
      now = new Date(value.getTime());
    },
    advanceMs(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

export class FakeMaintenanceRepository {
  challenges: any[] = [];
  sessions: any[] = [];
  jobs: any[] = [];
  failuresRemaining = 0;
  deleteFinishedCutoffs: Date[] = [];

  private maybeFail() {
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw new Error("simulated maintenance repository failure");
    }
  }

  async deleteExpiredLoginChallenges(now: Date): Promise<number> {
    this.maybeFail();
    const before = this.challenges.length;
    this.challenges = this.challenges.filter(
      (row) => new Date(row.expiresAt).getTime() > now.getTime(),
    );
    return before - this.challenges.length;
  }

  async deleteExpiredManagerSessions(now: Date): Promise<number> {
    this.maybeFail();
    const before = this.sessions.length;
    this.sessions = this.sessions.filter(
      (row) => new Date(row.expiresAt).getTime() > now.getTime(),
    );
    return before - this.sessions.length;
  }

  async deleteFinishedJobsBefore(cutoff: Date): Promise<number> {
    this.maybeFail();
    this.deleteFinishedCutoffs.push(new Date(cutoff.getTime()));
    const before = this.jobs.length;
    this.jobs = this.jobs.filter((job) => {
      if (job.status !== "done" && job.status !== "failed") return true;
      const finishedAt = new Date(
        job.completedAt ?? job.updatedAt ?? job.createdAt,
      ).getTime();
      return finishedAt >= cutoff.getTime();
    });
    return before - this.jobs.length;
  }
}

export class FakeScheduler {
  jobs: any[] = [];
  scheduleCalls = 0;

  async schedule(job: any): Promise<void> {
    this.scheduleCalls += 1;
    if (this.jobs.some((existing) => existing.dedupeKey === job.dedupeKey)) return;
    this.jobs.push({
      ...structuredClone(job),
      attempts: 0,
      status: "pending",
      lastError: null,
      completedAt: null,
    });
  }

  async runDue(
    now: Date,
    handler: (job: any) => Promise<void>,
  ): Promise<number> {
    let ran = 0;
    for (const job of this.jobs) {
      if (job.status !== "pending") continue;
      if (new Date(job.runAt).getTime() > now.getTime()) continue;
      job.attempts += 1;
      job.status = "running";
      ran += 1;
      try {
        await handler(job);
        job.lastError = null;
        job.status = "done";
        job.completedAt = new Date(now.getTime());
      } catch (error) {
        job.lastError = (error as Error)?.message ?? String(error);
        if (job.attempts >= (job.maxAttempts ?? 1)) {
          job.status = "failed";
          job.completedAt = new Date(now.getTime());
        } else {
          job.status = "pending";
          job.runAt = new Date(now.getTime() + (job.backoffMs ?? 0));
        }
      }
    }
    return ran;
  }
}

export function requireMethod(target: any, name: string): (...args: any[]) => any {
  if (typeof target?.[name] !== "function") {
    throw new Error(`Maintenance scheduler must expose ${name}()`);
  }
  return target[name].bind(target);
}

export async function ensureScheduled(maintenance: any): Promise<void> {
  return requireMethod(maintenance, "ensureScheduled")();
}

export async function handleMaintenanceJob(
  maintenance: any,
  job: any = {
    id: "maintenance-job",
    kind: MAINTENANCE_KIND,
    payload: {},
  },
): Promise<void> {
  return requireMethod(maintenance, "handleJob")(job);
}

export async function runDueMaintenanceJobs(
  world: MaintenanceWorld,
  maintenance: any = world.maintenance,
  now: Date = world.clock.now(),
): Promise<number> {
  return world.scheduler.runDue(now, (job) =>
    handleMaintenanceJob(maintenance, job),
  );
}

export async function createMaintenanceWorld(
  options: {
    initialNow?: Date;
    challenges?: any[];
    sessions?: any[];
    jobs?: any[];
  } = {},
): Promise<MaintenanceWorld> {
  const scheduling = await loadSchedulingModule();
  const factory = createMaintenanceSchedulerFactory(scheduling);
  const clock = createClock(options.initialNow ?? FIXED_NOW);
  const repository = new FakeMaintenanceRepository();
  repository.challenges.push(...(options.challenges ?? []).map((row) => structuredClone(row)));
  repository.sessions.push(...(options.sessions ?? []).map((row) => structuredClone(row)));
  repository.jobs.push(...(options.jobs ?? []).map((row) => structuredClone(row)));
  const scheduler = new FakeScheduler();
  const deps = {
    clock,
    scheduler,
    repository,
    logger: undefined,
  };
  const maintenance = factory(deps);

  function restart() {
    return factory(deps);
  }

  return {
    scheduling,
    factory,
    deps,
    clock,
    repository,
    scheduler,
    maintenance,
    restart,
  };
}

export interface MaintenanceWorld {
  scheduling: any;
  factory: (deps: any) => any;
  deps: any;
  clock: ReturnType<typeof createClock>;
  repository: FakeMaintenanceRepository;
  scheduler: FakeScheduler;
  maintenance: any;
  restart: () => any;
}

export function jobIds(rows: Array<{ id: string }>): string[] {
  return rows.map((row) => row.id).sort();
}
