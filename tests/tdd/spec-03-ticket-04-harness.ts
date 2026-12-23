import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  DEFAULT_IP,
  FakeGateway,
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  SESSION_COOKIE,
  VALID_ENV,
  cookieValue,
  createClock,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
} from "./spec-03-ticket-02-harness";
import {
  FakeOrdersRepository as BaseFakeOrdersRepository,
  FakePaymentsRepository,
  authRefusal,
  makeOrder,
} from "./spec-03-ticket-03-harness";

export {
  DEFAULT_IP,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cookieValue,
  createClock,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  makeOrder,
  postForm,
};

export const ACCEPT_TIME = new Date("2026-05-04T09:00:00.000Z");
export const NORMAL_DEADLINE = new Date("2026-05-11T09:00:00.000Z");
export const RUSH_DEADLINE = new Date("2026-05-07T09:00:00.000Z");
export const FLASH_COOKIE = "os_manager_flash";

export class FakeOrdersRepository extends BaseFakeOrdersRepository {
  // Guarded conditional update seam: writes only when the stored Order is still
  // in expectedState, matching the production guarded UPDATE ... WHERE state = ?.
  async updateIfState(row: any, expectedState: string): Promise<boolean> {
    const existing = this.rows.get(row.id);
    if (!existing || existing.state !== expectedState) return false;
    await super.update(row);
    return true;
  }
}

export { FakePaymentsRepository };

export class FakeScheduler {
  jobs: any[] = [];
  scheduleCalls = 0;
  failNextSchedule = false;

  snapshot() {
    return structuredClone(this.jobs);
  }

  restore(snapshot: any[]) {
    this.jobs = snapshot;
  }

  async schedule(job: any) {
    this.scheduleCalls += 1;
    if (this.failNextSchedule) {
      this.failNextSchedule = false;
      this.jobs.push(structuredClone(job));
      throw new Error("simulated scheduler failure");
    }
    this.jobs.push(structuredClone(job));
  }
}

export function makeAwaitingOrder(overrides: Record<string, any> = {}) {
  return makeOrder({
    id: "order-awaiting",
    state: "awaiting_acceptance",
    acceptedAt: null,
    deadlineAt: null,
    readyAt: null,
    deadlineMissedAt: null,
    cancelledAt: null,
    rush: false,
    ...overrides,
  });
}

export function createOrderingRuntime(
  options: { initialNow?: Date; orders?: any[] } = {},
) {
  const repository = new FakeOrdersRepository();
  const clock = createClock(options.initialNow ?? ACCEPT_TIME);
  const idSource = new FakeIdSource();
  const orders = createOrders({
    repository,
    pricing: createPricing(),
    clock,
    idSource,
  });
  for (const order of options.orders ?? []) repository.seed(order);
  return { repository, clock, idSource, orders };
}

export interface WorldOptions {
  env?: Record<string, string | undefined>;
  tokens?: string[];
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
}

export function createWorld(options: WorldOptions = {}) {
  const env = { ...VALID_ENV, ...(options.env ?? {}) };
  const config = parseConfig(env);
  const repository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? ACCEPT_TIME);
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
  for (const order of options.orders ?? []) ordersRepository.seed(order);
  for (const payment of options.payments ?? []) paymentsRepository.seedPayment(payment);

  const orders = createOrders({
    repository: ordersRepository,
    pricing: createPricing(),
    clock,
    idSource,
  });
  const payments = createPayments({ repository: paymentsRepository, clock });

  const scope = {
    customers: {},
    conversations: {},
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
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          scheduler.restore(schedulerSnapshot);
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

export function acceptPath(orderId: string): string {
  return `/manager/orders/${encodeURIComponent(orderId)}/accept`;
}

export function getOrderDetail(
  world: ReturnType<typeof createWorld>,
  rawSessionToken: string,
  orderId: string,
) {
  return getWithSession(
    world.app,
    `/manager/orders/${encodeURIComponent(orderId)}`,
    rawSessionToken,
  );
}

export function postAccept(
  world: ReturnType<typeof createWorld>,
  rawSessionToken: string,
  orderId: string,
  csrfToken?: string,
) {
  const fields: Record<string, string> = {};
  if (csrfToken !== undefined) fields.csrf_token = csrfToken;
  return postForm(world.app, acceptPath(orderId), fields, {
    cookie: `${SESSION_COOKIE}=${rawSessionToken}`,
  });
}
