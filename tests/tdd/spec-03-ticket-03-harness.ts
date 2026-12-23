import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  DEFAULT_IP,
  DASHBOARD_BASE_URL,
  DELIVERY_CHAT_ID,
  FIXED_NOW,
  FakeGateway,
  FakeIdSource,
  MANAGER_CHAT_ID,
  VALID_ENV,
  createClock,
  getLoginPage,
  postLoginRequest,
  sha256Hex,
} from "./spec-03-ticket-02-harness";
import {
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  SESSION_COOKIE,
  authRefusal,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
} from "./spec-03-ticket-02-harness";
import {
  FakeOrdersRepository as BaseFakeOrdersRepository,
  FakePaymentsRepository as BaseFakePaymentsRepository,
  makeOrder,
} from "./spec-02-ticket-04-harness";

export {
  DEFAULT_IP,
  DASHBOARD_BASE_URL,
  DELIVERY_CHAT_ID,
  FIXED_NOW,
  FakeGateway,
  FakeIdSource,
  MANAGER_CHAT_ID,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  createClock,
  findCookie,
  getLoginPage,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
  postLoginRequest,
  sha256Hex,
};
export { makeOrder };

const ACTIVE_STATES = ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"];

export class FakeOrdersRepository extends BaseFakeOrdersRepository {
  reads = 0;
  writes = 0;

  async listAll(filter?: string) {
    this.reads += 1;
    const states =
      filter === "active"
        ? ACTIVE_STATES
        : filter === "awaiting_acceptance"
          ? ["awaiting_acceptance"]
          : filter === "delivered"
            ? ["delivered"]
            : filter === "cancelled"
              ? ["cancelled"]
              : null;
    return [...this.rows.values()]
      .filter((row) => states === null || states.includes(row.state))
      .map((row) => structuredClone(row));
  }

  async list() {
    return this.listAll();
  }

  async findAll() {
    return this.listAll();
  }

  async listByFilter(filter?: string) {
    this.reads += 1;
    return this.listAll(filter);
  }

  async listForDashboard(filter?: string) {
    return this.listByFilter(filter);
  }

  async listByState(state: string) {
    this.reads += 1;
    return this.listAll(state);
  }

  async insert(row: any) {
    this.writes += 1;
    return super.insert(row);
  }

  async update(row: any) {
    this.writes += 1;
    return super.update(row);
  }

  async getById(id: string) {
    this.reads += 1;
    return super.getById(id);
  }

  async listByCustomer(customerPhone: string) {
    this.reads += 1;
    return super.listByCustomer(customerPhone);
  }

  async findActiveByCustomer(customerPhone: string) {
    this.reads += 1;
    return super.findActiveByCustomer(customerPhone);
  }
}

export class FakePaymentsRepository extends BaseFakePaymentsRepository {
  writes = 0;

  seedPayment(payment: any) {
    this.payments.set(payment.id, structuredClone(payment));
  }

  async listPaymentsByOrder(orderId: string) {
    return super.listPaymentsByOrder(orderId);
  }

  async listAll() {
    return [...this.payments.values()].map((payment) => structuredClone(payment));
  }

  async listPaymentsByOrders(orderIds: string[]) {
    return [...this.payments.values()]
      .filter((payment) => orderIds.includes(payment.orderId))
      .map((payment) => structuredClone(payment));
  }

  async insertPayment(payment: any) {
    this.writes += 1;
    return super.insertPayment(payment);
  }

  async updatePayment(payment: any) {
    this.writes += 1;
    return super.updatePayment(payment);
  }
}

export function makePayment(overrides: Record<string, any> = {}) {
  return {
    id: "seed-payment-1",
    orderId: "seed-order-1",
    revisionRequestId: null,
    purpose: "deposit",
    amountStars: 400,
    telegramPaymentChargeId: "tg-charge-1",
    providerPaymentChargeId: "prov-charge-1",
    telegramUserId: "telegram-user-1",
    paidAt: FIXED_NOW,
    appliedAt: FIXED_NOW,
    refundedAt: null,
    createdAt: FIXED_NOW,
    ...overrides,
  };
}

export interface TestWorldOptions {
  env?: Record<string, string | undefined>;
  tokens?: string[];
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
}

export function createTestWorld(options: TestWorldOptions = {}) {
  const env = { ...VALID_ENV, ...(options.env ?? {}) };
  const config = parseConfig(env);
  const repository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? FIXED_NOW);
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
  const orders = createOrders({
    repository: ordersRepository,
    pricing: createPricing(),
    clock,
    idSource,
  });
  const payments = createPayments({
    repository: paymentsRepository,
    clock,
  });
  for (const order of options.orders ?? []) ordersRepository.seed(order);
  for (const payment of options.payments ?? []) paymentsRepository.seedPayment(payment);
  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
    orders,
    payments,
  });
  return {
    app,
    config,
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    gateway,
    managerAuth,
    orders,
    payments,
    ordersRepository,
    paymentsRepository,
  };
}

export async function loggedInWorld(options: TestWorldOptions = {}) {
  const world = createTestWorld(options);
  const login = await loginViaHttp(world);
  return { world, login };
}

export function getOrdersPage(world: ReturnType<typeof createTestWorld>, rawSessionToken: string, query = "") {
  return getWithSession(world.app, `/manager/orders${query}`, rawSessionToken);
}

export function getOrderDetail(
  world: ReturnType<typeof createTestWorld>,
  rawSessionToken: string,
  orderId: string,
) {
  return getWithSession(
    world.app,
    `/manager/orders/${encodeURIComponent(orderId)}`,
    rawSessionToken,
  );
}
