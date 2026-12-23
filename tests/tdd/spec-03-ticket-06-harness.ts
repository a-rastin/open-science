import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  ACCEPT_TIME,
  NORMAL_DEADLINE,
  RUSH_DEADLINE,
  acceptPath,
  createOrderingRuntime,
  makeAwaitingOrder,
  postAccept,
} from "./spec-03-ticket-04-harness";
import {
  DEFAULT_IP,
  FakeConversationStore,
  FakeCustomers,
  FakeGateway,
  FakeOrdersRepository as BaseFakeOrdersRepository,
  FakePaymentsRepository,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cookieValue,
  createClock,
  findCookie,
  getOrderDetail,
  getWithSession,
  header,
  loginViaHttp,
  makeOrder,
  makePayment,
  makeStateOrder,
  postForm,
} from "./spec-03-ticket-05-harness";
import {
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
} from "./spec-03-ticket-02-harness";

export {
  ACCEPT_TIME,
  DEFAULT_IP,
  FakeConversationStore,
  FakeCustomers,
  FakeGateway,
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  FakePaymentsRepository,
  NORMAL_DEADLINE,
  RUSH_DEADLINE,
  SESSION_COOKIE,
  VALID_ENV,
  acceptPath,
  authRefusal,
  cookieValue,
  createClock,
  createOrderingRuntime,
  findCookie,
  getOrderDetail,
  getWithSession,
  header,
  loginViaHttp,
  makeAwaitingOrder,
  makeOrder,
  makePayment,
  makeStateOrder,
  postAccept,
  postForm,
};

export const DEADLINE = new Date("2026-06-15T11:00:00.000Z");
export const BEFORE_DEADLINE = new Date(DEADLINE.getTime() - 1);
export const AFTER_DEADLINE = new Date(DEADLINE.getTime() + 1);
export const ONE_MINUTE_MS = 60_000;

export class FakeOrdersRepository extends BaseFakeOrdersRepository {
  failUpdates = 0;

  private maybeFailUpdate() {
    if (this.failUpdates > 0) {
      this.failUpdates -= 1;
      throw new Error("simulated deadline marker write failure");
    }
  }

  async update(row: any): Promise<void> {
    this.maybeFailUpdate();
    return super.update(row);
  }

  async updateIfState(row: any, expectedState: string): Promise<boolean> {
    this.maybeFailUpdate();
    return super.updateIfState(row, expectedState);
  }
}

export class FakeScheduler {
  jobs: any[] = [];
  scheduleCalls = 0;
  failNextSchedule = false;

  snapshot() {
    return structuredClone(this.jobs);
  }

  restore(snapshot: any[]) {
    if (this.jobs.length === snapshot.length) {
      snapshot.forEach((row, index) => {
        const job = this.jobs[index];
        for (const key of Object.keys(job)) {
          if (!(key in row)) delete job[key];
        }
        Object.assign(job, structuredClone(row));
      });
      return;
    }
    this.jobs = structuredClone(snapshot);
  }

  async schedule(job: any) {
    this.scheduleCalls += 1;
    if (this.jobs.some((existing) => existing.dedupeKey === job.dedupeKey)) return;
    this.jobs.push({
      ...structuredClone(job),
      attempts: 0,
      status: "pending",
      lastError: null,
    });
    if (this.failNextSchedule) {
      this.failNextSchedule = false;
      throw new Error("simulated scheduler failure");
    }
  }

  async runDue(now: Date, handler: (job: any) => Promise<void>): Promise<number> {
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
      } catch (error) {
        job.lastError = (error as Error)?.message ?? String(error);
        if (job.attempts >= (job.maxAttempts ?? 1)) {
          job.status = "failed";
        } else {
          job.status = "pending";
          job.runAt = new Date(now.getTime() + (job.backoffMs ?? 0));
        }
      }
    }
    return ran;
  }
}

export async function markDeadlineMissed(orders: any, orderId: string): Promise<void> {
  const method = orders?.markDeadlineMissed;
  if (typeof method !== "function") {
    throw new Error("Orders.markDeadlineMissed is not implemented");
  }
  return method.call(orders, orderId);
}

export async function handleDeadlineDue(
  operations: any,
  orderId: string,
): Promise<void> {
  const method = operations?.handleDeadlineDue;
  if (typeof method !== "function") {
    throw new Error("Operations.handleDeadlineDue is not implemented");
  }
  return method.call(operations, orderId);
}

export async function runDueJobs(
  world: ReturnType<typeof createWorld>,
  now: Date = world.clock.now(),
): Promise<number> {
  return world.scheduler.runDue(now, async (job) => {
    if (job.kind !== "order.deadline_due") {
      throw new Error(`unexpected job kind: ${job.kind}`);
    }
    await handleDeadlineDue(world.operations, job.payload?.orderId);
  });
}

export interface WorldOptions {
  env?: Record<string, string | undefined>;
  tokens?: string[];
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
  invoices?: any[];
}

export function createWorld(options: WorldOptions = {}) {
  const env = { ...VALID_ENV, ...(options.env ?? {}) };
  const config = parseConfig(env);
  const repository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? DEADLINE);
  const idSource = new FakeIdSource();
  const oneTimeCodeSource = new FakeOneTimeCodeSource(options.tokens ?? []);
  const gateway = new FakeGateway();
  const managerAuth = createManagerAuthentication({
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const ordersRepository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const scheduler = new FakeScheduler();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();

  for (const order of options.orders ?? []) ordersRepository.seed(order);
  for (const payment of options.payments ?? []) paymentsRepository.seedPayment(payment);
  for (const invoice of options.invoices ?? []) void paymentsRepository.insertInvoice(invoice);

  const orders = createOrders({
    repository: ordersRepository,
    pricing: createPricing(),
    clock,
    idSource,
  });
  const payments = createPayments({ repository: paymentsRepository, clock });

  const scope = {
    customers,
    conversations,
    orders,
    payments,
    scheduler,
  };

  let queue: Promise<unknown> = Promise.resolve();
  const uow = {
    run<T>(work: (current: typeof scope) => Promise<T>): Promise<T> {
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const paymentsSnapshot = paymentsRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          scheduler.restore(schedulerSnapshot);
          conversations.restore(conversationsSnapshot);
          throw error;
        }
      });
      queue = next.then(
        () => undefined,
        () => undefined,
      );
      return next as Promise<T>;
    },
  };

  const operations = createOperations({ uow, gateway, clock, idSource });
  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
    orders,
    payments,
    operations,
  } as any);

  return {
    app,
    config,
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    gateway,
    managerAuth,
    ordersRepository,
    paymentsRepository,
    scheduler,
    conversations,
    customers,
    orders,
    payments,
    uow,
    operations,
  };
}

export async function loggedInWorld(options: WorldOptions = {}) {
  const world = createWorld(options);
  const login = await loginViaHttp(world);
  return { world, login };
}

export function getOrdersPage(
  world: ReturnType<typeof createWorld>,
  rawSessionToken: string,
  query = "",
) {
  return getWithSession(world.app, `/manager/orders${query}`, rawSessionToken);
}
