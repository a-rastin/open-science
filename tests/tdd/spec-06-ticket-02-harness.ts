import { expect } from "vitest";
import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createDeliverables } from "../../src/modules/deliverables/index";
import { createRevisions } from "../../src/modules/revisions/index";
import {
  CUSTOMER_USER,
  FakeConversationStore,
  FakeCustomers,
  FakeDeliverablesRepository,
  FakeIdSource,
  FakeOrdersRepository,
  FakePaymentsRepository,
  FakeRevisionsRepository,
  FakeScheduler,
  LATER,
  NOW,
  createClock,
  makeRevisionRequest,
  makeStateOrder,
} from "./spec-05-ticket-01-harness";
import {
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cookieValue,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
} from "./spec-03-ticket-02-harness";
import { makeRevisionWithStatus } from "./spec-05-ticket-05-harness";

export {
  CUSTOMER_USER,
  FakeConversationStore,
  FakeCustomers,
  FakeDeliverablesRepository,
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  FakeOrdersRepository,
  FakePaymentsRepository,
  FakeRevisionsRepository,
  FakeScheduler,
  LATER,
  NOW,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cookieValue,
  createClock,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  makeRevisionRequest,
  makeRevisionWithStatus,
  makeStateOrder,
  postForm,
};

export const FLASH_COOKIE = "os_manager_flash";

export function makePayment(overrides: Record<string, any> = {}) {
  const id = overrides.id ?? "payment-1";
  return {
    id,
    orderId: "order-1",
    revisionRequestId: null,
    purpose: "deposit",
    amountStars: 400,
    telegramPaymentChargeId: `tg-charge-${id}`,
    providerPaymentChargeId: `provider-charge-${id}`,
    telegramUserId: CUSTOMER_USER,
    paidAt: NOW,
    appliedAt: NOW,
    refundedAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

export class FakeTelegramError extends Error {
  readonly method: string;
  readonly errorCode: number;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | null;

  constructor(
    errorCode: number,
    message: string,
    options: {
      method?: string;
      retryable?: boolean;
      retryAfterSeconds?: number | null;
    } = {},
  ) {
    super(message);
    this.name = "TelegramError";
    this.method = options.method ?? "refundStarPayment";
    this.errorCode = errorCode;
    this.retryable = options.retryable ?? false;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}

type QueuedRefundOutcome = { ok: true } | { error: unknown };

export class QueuedRefundGateway {
  messages: any[] = [];
  invoiceLinks: any[] = [];
  preCheckoutAnswers: any[] = [];
  refundCalls: Array<{
    userId: string;
    telegramPaymentChargeId: string;
    [key: string]: unknown;
  }> = [];
  queuedRefundOutcomes: QueuedRefundOutcome[] = [];
  refundGate: Promise<void> | null = null;
  private refundWaiters: Array<{ count: number; resolve: () => void }> = [];

  queueRefundSuccess(): void {
    this.queuedRefundOutcomes.push({ ok: true });
  }

  queueRefundError(error: unknown): void {
    this.queuedRefundOutcomes.push({ error });
  }

  waitForRefundCalls(count = 1, timeoutMs = 2000): Promise<void> {
    if (this.refundCalls.length >= count) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      let waiter: { count: number; resolve: () => void };
      const timer = setTimeout(() => {
        this.refundWaiters = this.refundWaiters.filter((row) => row !== waiter);
        reject(new Error(`no refund call started within ${timeoutMs}ms`));
      }, timeoutMs);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      waiter = { count, resolve: done };
      this.refundWaiters.push(waiter);
    });
  }

  private resolveRefundWaiters(): void {
    const remaining: Array<{ count: number; resolve: () => void }> = [];
    for (const waiter of this.refundWaiters) {
      if (this.refundCalls.length >= waiter.count) waiter.resolve();
      else remaining.push(waiter);
    }
    this.refundWaiters = remaining;
  }

  async sendMessage(input: any) {
    this.messages.push(structuredClone(input));
    return { messageId: this.messages.length };
  }

  async editMessageText(_input: any): Promise<void> {}

  async answerCallbackQuery(_input: any): Promise<void> {}

  async createInvoiceLink(input: any) {
    this.invoiceLinks.push(structuredClone(input));
    return `https://t.me/$invoice-${this.invoiceLinks.length}`;
  }

  async answerPreCheckoutQuery(input: any): Promise<void> {
    this.preCheckoutAnswers.push(structuredClone(input));
  }

  async sendDocument(_input: any) {
    return {
      chatId: "chat",
      messageId: 1,
      fileId: "file-1",
      fileUniqueId: "unique-1",
    };
  }

  async refundStarPayment(input: any): Promise<boolean> {
    this.refundCalls.push(structuredClone(input));
    this.resolveRefundWaiters();
    if (this.refundGate) await this.refundGate;
    const outcome = this.queuedRefundOutcomes.shift();
    if (outcome && "error" in outcome) throw outcome.error;
    return true;
  }

  async getMe() {
    return { username: "open_science_test_bot" };
  }
}

export function createRefundPayments(
  options: {
    initialNow?: Date;
    payments?: any[];
    invoices?: any[];
    gateway?: QueuedRefundGateway;
  } = {},
) {
  const clock = createClock(options.initialNow ?? NOW);
  const repository = new FakePaymentsRepository();
  for (const payment of options.payments ?? []) repository.seedPayment(payment);
  for (const invoice of options.invoices ?? []) void repository.insertInvoice(invoice);
  const gateway = options.gateway ?? new QueuedRefundGateway();
  const payments = createPayments({ repository, clock, gateway } as any);
  return { clock, repository, gateway, payments };
}

export function refundOperation(payments: any): (paymentId: string) => Promise<unknown> {
  const candidate =
    payments?.refundPayment ?? payments?.recordRefund ?? payments?.refund;
  if (typeof candidate !== "function") {
    throw new Error(
      "Payments refund operation is not implemented (expected refundPayment or recordRefund)",
    );
  }
  return candidate.bind(payments);
}

export function refundPayment(payments: any, paymentId: string): Promise<unknown> {
  return refundOperation(payments)(paymentId);
}

export class RecordingLogger {
  records: Array<{ level: string; args: unknown[] }> = [];

  private push(level: string, args: unknown[]) {
    this.records.push({ level, args });
  }

  debug(...args: unknown[]) {
    this.push("debug", args);
  }

  info(...args: unknown[]) {
    this.push("info", args);
  }

  warn(...args: unknown[]) {
    this.push("warn", args);
  }

  error(...args: unknown[]) {
    this.push("error", args);
  }
}

export interface RefundWorldOptions {
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
  invoices?: any[];
  revisions?: any[];
}

export function createRefundWorld(options: RefundWorldOptions = {}) {
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const gateway = new QueuedRefundGateway();
  const ordersRepository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const deliverablesRepository = new FakeDeliverablesRepository();
  const revisionsRepository = new FakeRevisionsRepository();
  const scheduler = new FakeScheduler();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();

  for (const order of options.orders ?? []) ordersRepository.seed(order);
  for (const payment of options.payments ?? []) paymentsRepository.seedPayment(payment);
  for (const invoice of options.invoices ?? []) void paymentsRepository.insertInvoice(invoice);
  for (const revision of options.revisions ?? []) {
    revisionsRepository.seedRequest(revision);
  }

  const orders = createOrders({
    repository: ordersRepository,
    pricing: createPricing(),
    clock,
    idSource,
  });
  const payments = createPayments({
    repository: paymentsRepository,
    clock,
    gateway,
  } as any);
  const deliverables = createDeliverables({
    repository: deliverablesRepository,
    gateway,
    clock,
    idSource,
    deliveryChatId: "-100900002",
  } as any);
  const revisions = createRevisions({
    repository: revisionsRepository,
    orders,
    deliverables,
    payments,
    clock,
    idSource,
  } as any);

  const scope = {
    customers,
    conversations,
    orders,
    payments,
    deliverables,
    revisions,
    scheduler,
  };

  let queue: Promise<unknown> = Promise.resolve();
  const uow = {
    run<T>(work: (current: typeof scope) => Promise<T>): Promise<T> {
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const paymentsSnapshot = paymentsRepository.snapshot();
        const deliverablesSnapshot = deliverablesRepository.snapshot();
        const revisionsSnapshot = revisionsRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          deliverablesRepository.restore(deliverablesSnapshot);
          revisionsRepository.restore(revisionsSnapshot);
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

  const logger = new RecordingLogger();
  const operations = createOperations({
    uow,
    gateway,
    clock,
    idSource,
    managerChatId: "900001",
    logger,
  } as any);

  const config = parseConfig(VALID_ENV);
  const managerAuthRepository = new FakeManagerAuthRepository();
  const oneTimeCodeSource = new FakeOneTimeCodeSource([]);
  const managerAuth = createManagerAuthentication({
    repository: managerAuthRepository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
    orders,
    payments,
    deliverables,
    revisions,
    operations,
  } as any);

  return {
    clock,
    idSource,
    gateway,
    logger,
    ordersRepository,
    paymentsRepository,
    deliverablesRepository,
    revisionsRepository,
    scheduler,
    conversations,
    customers,
    orders,
    payments,
    deliverables,
    revisions,
    uow,
    operations,
    config,
    managerAuth,
    managerAuthRepository,
    repository: managerAuthRepository,
    oneTimeCodeSource,
    app,
  };
}

export async function loggedInRefundWorld(options: RefundWorldOptions = {}) {
  const world = createRefundWorld(options);
  const login = await loginViaHttp(world as any);
  return { world, login };
}

export function refundPath(paymentId: string): string {
  return `/manager/payments/${encodeURIComponent(paymentId)}/refund`;
}

export function postRefund(
  world: ReturnType<typeof createRefundWorld>,
  rawSessionToken: string,
  paymentId: string,
  csrfToken?: string,
) {
  const fields: Record<string, string> = {};
  if (csrfToken !== undefined) fields.csrf_token = csrfToken;
  return postForm(world.app, refundPath(paymentId), fields, {
    cookie: `${SESSION_COOKIE}=${rawSessionToken}`,
  });
}

export function listItemContaining(body: string, marker: string): string {
  const items = body
    .split("<li>")
    .slice(1)
    .map((part) => part.split("</li>")[0]);
  const item = items.find((candidate) => candidate.includes(marker));
  if (!item) throw new Error(`no list item containing "${marker}"`);
  return item;
}

export function paymentItem(body: string, chargeId: string): string {
  return listItemContaining(body, chargeId);
}

export function errorBlockText(body: string): string {
  const match = /<p[^>]*class="error"[^>]*>([\s\S]*?)<\/p>/.exec(body);
  return match ? match[1] : "";
}

export function flashFromResponse(response: any): string | undefined {
  const line = findCookie(response, FLASH_COOKIE);
  if (!line) return undefined;
  return decodeURIComponent(cookieValue(line));
}

export function headerLocation(response: any): string | undefined {
  return header(response, "location");
}

export function snapshotRefundWorld(world: ReturnType<typeof createRefundWorld>) {
  return {
    orders: world.ordersRepository.snapshot(),
    payments: world.paymentsRepository.snapshot(),
    deliverables: world.deliverablesRepository.snapshot(),
    revisions: world.revisionsRepository.snapshot(),
    scheduler: world.scheduler.snapshot(),
    conversations: world.conversations.snapshot(),
  };
}

export async function loadTelegramPlatform(): Promise<any> {
  try {
    return await import("../../src/modules/platform/index");
  } catch (error) {
    throw new Error(
      `Telegram Gateway platform module is not implemented at src/modules/platform/index.ts: ${String(error)}`,
    );
  }
}

export async function createTelegramGatewayForTest(input: {
  botToken: string;
  logger?: any;
  [key: string]: unknown;
}): Promise<any> {
  const platform = await loadTelegramPlatform();
  const factory =
    platform.createTelegramGateway ?? platform.createTelegramGatewayAdapter;
  if (typeof factory !== "function") {
    throw new Error(
      "Telegram platform must export createTelegramGateway",
    );
  }
  return factory(input);
}

export async function telegramErrorClass(): Promise<any> {
  const platform = await loadTelegramPlatform();
  if (typeof platform.TelegramError !== "function") {
    throw new Error("Telegram platform must export TelegramError");
  }
  return platform.TelegramError;
}

export function serializeUnknown(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, item) =>
      item instanceof Error
        ? { name: item.name, message: item.message, stack: item.stack }
        : item,
    );
  } catch {
    return String(value);
  }
}

export function expectPersianText(value: string) {
  expect(value).toMatch(/[\u0600-\u06FF]/);
}
