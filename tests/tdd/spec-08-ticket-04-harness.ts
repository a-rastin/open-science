import { createOperations } from "../../src/app/operations/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  FakeConversationStore,
  FakeCustomers,
} from "./spec-03-ticket-05-harness";
import { FakeIdSource, createClock } from "./spec-03-ticket-01-harness";
import { FakeOrdersRepository } from "./spec-02-ticket-04-harness";

export {
  FakeConversationStore,
  FakeCustomers,
  FakeIdSource,
  FakeOrdersRepository,
  createClock,
};

export const NOW = new Date("2026-06-15T12:00:00.000Z");
export const CUSTOMER_CHAT = "customer-chat-1";
export const CUSTOMER_USER = "customer-user-1";
export const CUSTOMER_PHONE = "+989120000101";

export const VERSION_ONE = {
  version: 1,
  professionalBase: 800,
  clinicalBase: 1000,
  rushSurcharge: 150,
  revisionFee: 100,
  publishedAt: new Date("2026-01-15T10:00:00.000Z"),
  managerChatId: null,
  formId: null,
};

export class FakePricingRepository {
  versions = new Map<number, any>();
  currentVersion: number | null = 1;

  constructor(seed = true) {
    if (seed) this.versions.set(1, structuredClone(VERSION_ONE));
  }

  snapshot() {
    return {
      versions: new Map(
        [...this.versions.entries()].map(([version, row]) => [
          version,
          structuredClone(row),
        ]),
      ),
      currentVersion: this.currentVersion,
    };
  }

  restore(snapshot: any) {
    this.versions = new Map(
      [...snapshot.versions.entries()].map(([version, row]) => [
        version,
        structuredClone(row),
      ]),
    );
    this.currentVersion = snapshot.currentVersion;
  }

  async getCurrent() {
    if (this.currentVersion === null) return null;
    return this.getVersion(this.currentVersion);
  }

  async getVersion(version: number) {
    const row = this.versions.get(version);
    return row ? structuredClone(row) : null;
  }

  setCurrent(version: number | null) {
    this.currentVersion = version;
  }
}

function uniqueConstraintError(message: string): Error {
  const error = new Error(message);
  (error as any).code = "23505";
  return error;
}

export class FakePaymentsRepository {
  invoices = new Map<string, any>();
  payments = new Map<string, any>();

  snapshot() {
    return {
      invoices: new Map(
        [...this.invoices.entries()].map(([id, row]) => [
          id,
          structuredClone(row),
        ]),
      ),
      payments: new Map(
        [...this.payments.entries()].map(([id, row]) => [
          id,
          structuredClone(row),
        ]),
      ),
    };
  }

  restore(snapshot: any) {
    this.invoices = new Map(
      [...snapshot.invoices.entries()].map(([id, row]) => [
        id,
        structuredClone(row),
      ]),
    );
    this.payments = new Map(
      [...snapshot.payments.entries()].map(([id, row]) => [
        id,
        structuredClone(row),
      ]),
    );
  }

  seedInvoice(invoice: any) {
    this.invoices.set(invoice.id, structuredClone(invoice));
  }

  seedPayment(payment: any) {
    this.payments.set(payment.id, structuredClone(payment));
  }

  async insertInvoice(invoice: any) {
    if (this.invoices.has(invoice.id)) {
      throw uniqueConstraintError("invoices.id must be unique");
    }
    for (const existing of this.invoices.values()) {
      if (existing.payload === invoice.payload) {
        throw uniqueConstraintError("invoice payload must be unique");
      }
      if (
        existing.purpose === invoice.purpose &&
        existing.orderId === invoice.orderId &&
        (existing.revisionRequestId ?? null) ===
          (invoice.revisionRequestId ?? null)
      ) {
        throw uniqueConstraintError("one invoice per target and purpose");
      }
    }
    this.invoices.set(invoice.id, structuredClone(invoice));
  }

  async insertInvoiceIfAbsent(invoice: any) {
    return this.insertInvoiceOrGetExisting(invoice);
  }

  async createInvoiceIfAbsent(invoice: any) {
    return this.insertInvoiceOrGetExisting(invoice);
  }

  async ensureInvoice(invoice: any) {
    return this.insertInvoiceOrGetExisting(invoice);
  }

  async insertInvoiceOrGetExisting(invoice: any) {
    const target = {
      orderId: invoice.orderId,
      purpose: invoice.purpose,
      revisionRequestId: invoice.revisionRequestId ?? null,
    };
    const existing = await this.getInvoiceForTarget(target);
    if (existing) return { inserted: false, invoice: existing };
    try {
      await this.insertInvoice(invoice);
      return { inserted: true, invoice: structuredClone(invoice) };
    } catch (error) {
      if ((error as any)?.code !== "23505") throw error;
      const winner =
        (await this.getInvoiceForTarget(target)) ??
        (await this.findInvoiceByPayload(invoice.payload));
      if (!winner) throw error;
      return { inserted: false, invoice: winner };
    }
  }

  async getInvoiceForTarget(target: any) {
    for (const invoice of this.invoices.values()) {
      if (
        invoice.purpose === target.purpose &&
        invoice.orderId === (target.orderId ?? null) &&
        (invoice.revisionRequestId ?? null) ===
          (target.revisionRequestId ?? null)
      ) {
        return structuredClone(invoice);
      }
    }
    return null;
  }

  async findInvoiceForTargetForUpdate(target: any) {
    return this.getInvoiceForTarget(target);
  }

  async findInvoiceByPayload(payload: string) {
    for (const invoice of this.invoices.values()) {
      if (invoice.payload === payload) return structuredClone(invoice);
    }
    return null;
  }

  async insertPayment(payment: any) {
    for (const existing of this.payments.values()) {
      if (
        existing.telegramPaymentChargeId === payment.telegramPaymentChargeId
      ) {
        throw uniqueConstraintError(
          "telegram_payment_charge_id must be unique",
        );
      }
    }
    this.payments.set(payment.id, structuredClone(payment));
  }

  async updatePayment(payment: any) {
    if (!this.payments.has(payment.id)) {
      throw new Error("Payment not found");
    }
    this.payments.set(payment.id, structuredClone(payment));
  }

  async getPaymentById(paymentId: string) {
    const row = this.payments.get(paymentId);
    return row ? structuredClone(row) : null;
  }

  async findPaymentByChargeId(chargeId: string) {
    for (const payment of this.payments.values()) {
      if (payment.telegramPaymentChargeId === chargeId) {
        return structuredClone(payment);
      }
    }
    return null;
  }

  async listPaymentsByOrder(orderId: string) {
    return [...this.payments.values()]
      .filter((payment) => payment.orderId === orderId)
      .map((payment) => structuredClone(payment));
  }

  async findApplied(target: any) {
    for (const payment of this.payments.values()) {
      if (
        payment.appliedAt !== null &&
        payment.refundedAt === null &&
        payment.purpose === target.purpose &&
        payment.orderId === (target.orderId ?? null) &&
        (payment.revisionRequestId ?? null) ===
          (target.revisionRequestId ?? null)
      ) {
        return structuredClone(payment);
      }
    }
    return null;
  }

  allInvoices() {
    return [...this.invoices.values()].map((row) => structuredClone(row));
  }

  invoicesForOrder(orderId: string) {
    return this.allInvoices().filter((invoice) => invoice.orderId === orderId);
  }
}

function gatewayError(
  message: string,
  method: string,
  options: { retryAfterSeconds?: number; errorCode?: number } = {},
): Error {
  const error = new Error(message) as Error & Record<string, unknown>;
  error.method = method;
  error.errorCode = options.errorCode ?? 500;
  error.retryable = true;
  if (options.retryAfterSeconds !== undefined) {
    error.retryAfterSeconds = options.retryAfterSeconds;
  }
  return error;
}

export class RecordingGateway {
  messages: any[] = [];
  invoiceLinks: any[] = [];
  sendDocumentCalls: any[] = [];
  preCheckoutAnswers: any[] = [];
  refundCalls: any[] = [];
  invoiceLinkBehaviors: Array<
    | { type: "error"; error: Error }
    | { type: "lost"; error: Error }
  > = [];
  sendMessageBehaviors: Array<{ type: "error"; error: Error }> = [];
  invoiceLinkGate: Promise<void> | null = null;
  sendMessageGate: Promise<void> | null = null;
  private invoiceLinkWaiters: Array<{
    count: number;
    resolve: () => void;
  }> = [];
  private sendMessageWaiters: Array<{
    count: number;
    resolve: () => void;
  }> = [];

  failNextInvoiceLink(
    message = "Telegram createInvoiceLink failed",
    options: { retryAfterSeconds?: number; errorCode?: number } = {},
  ) {
    this.invoiceLinkBehaviors.push({
      type: "error",
      error: gatewayError(message, "createInvoiceLink", options),
    });
  }

  loseNextInvoiceLink(message = "Telegram response lost") {
    this.invoiceLinkBehaviors.push({
      type: "lost",
      error: gatewayError(message, "createInvoiceLink", { errorCode: 0 }),
    });
  }

  failNextSendMessage(message = "Telegram sendMessage failed") {
    this.sendMessageBehaviors.push({
      type: "error",
      error: gatewayError(message, "sendMessage"),
    });
  }

  waitForInvoiceLinkAttempts(count: number): Promise<void> {
    if (this.invoiceLinks.length >= count) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.invoiceLinkWaiters.push({ count, resolve });
    });
  }

  waitForSendMessageAttempts(count: number): Promise<void> {
    if (this.messages.length >= count) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.sendMessageWaiters.push({ count, resolve });
    });
  }

  private notifyInvoiceLinkWaiters() {
    const remaining: typeof this.invoiceLinkWaiters = [];
    for (const waiter of this.invoiceLinkWaiters) {
      if (this.invoiceLinks.length >= waiter.count) waiter.resolve();
      else remaining.push(waiter);
    }
    this.invoiceLinkWaiters = remaining;
  }

  private notifySendMessageWaiters() {
    const remaining: typeof this.sendMessageWaiters = [];
    for (const waiter of this.sendMessageWaiters) {
      if (this.messages.length >= waiter.count) waiter.resolve();
      else remaining.push(waiter);
    }
    this.sendMessageWaiters = remaining;
  }

  async createInvoiceLink(input: any): Promise<string> {
    const recorded = structuredClone(input);
    this.invoiceLinks.push(recorded);
    this.notifyInvoiceLinkWaiters();
    if (this.invoiceLinkGate) await this.invoiceLinkGate;
    const behavior = this.invoiceLinkBehaviors.shift();
    if (behavior?.type === "error") throw behavior.error;
    const link = "https://t.me/$invoice-" + this.invoiceLinks.length;
    if (behavior?.type === "lost") throw behavior.error;
    return link;
  }

  async sendMessage(input: any): Promise<{ messageId: number }> {
    const behavior = this.sendMessageBehaviors.shift();
    if (behavior?.type === "error") throw behavior.error;
    if (this.sendMessageGate) await this.sendMessageGate;
    this.messages.push(structuredClone(input));
    this.notifySendMessageWaiters();
    return { messageId: this.messages.length };
  }

  async sendDocument(input: any) {
    this.sendDocumentCalls.push(structuredClone(input));
    return {};
  }

  async answerPreCheckoutQuery(input: any) {
    this.preCheckoutAnswers.push(structuredClone(input));
  }

  async refundStarPayment(input: any) {
    this.refundCalls.push(structuredClone(input));
    return true;
  }
}

export class FakeInvoiceScheduler {
  jobs: any[] = [];
  scheduleCalls = 0;
  failNextSchedule = false;
  private nextJobId = 0;

  snapshot() {
    return structuredClone(this.jobs);
  }

  restore(snapshot: any[]) {
    this.jobs = structuredClone(snapshot);
  }

  private newJob(job: any) {
    this.nextJobId += 1;
    return {
      ...structuredClone(job),
      id: job.id ?? "job-" + this.nextJobId,
      runAt: new Date(job.runAt),
      attempts: 0,
      maxAttempts: job.maxAttempts ?? 8,
      backoffMs: job.backoffMs ?? 5_000,
      status: "pending",
      lastError: null,
      completedAt: null,
    };
  }

  async schedule(job: any) {
    this.scheduleCalls += 1;
    const shouldFail = this.failNextSchedule;
    if (shouldFail) this.failNextSchedule = false;
    const existing = this.jobs.find(
      (candidate) => candidate.dedupeKey === job.dedupeKey,
    );
    if (existing) {
      if (existing.status === "pending" || existing.status === "running") {
        if (shouldFail) throw new Error("simulated scheduler failure");
        return;
      }
      Object.assign(existing, this.newJob(job), { id: existing.id });
    } else {
      this.jobs.push(this.newJob(job));
    }
    if (shouldFail) throw new Error("simulated scheduler failure");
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
        job.completedAt = new Date(now);
      } catch (error) {
        job.lastError = (error as Error)?.message ?? String(error);
        if (job.attempts >= (job.maxAttempts ?? 1)) {
          job.status = "failed";
          job.completedAt = new Date(now);
        } else {
          job.status = "pending";
          const retryAfter = (error as any)?.retryAfterSeconds;
          const delayMs =
            typeof retryAfter === "number" &&
            Number.isFinite(retryAfter) &&
            retryAfter >= 0
              ? retryAfter * 1000
              : Math.min(
                  (job.backoffMs ?? 5_000) * 2 ** (job.attempts - 1),
                  60 * 60 * 1000,
                );
          job.runAt = new Date(now.getTime() + delayMs);
        }
      }
    }
    return ran;
  }
}

export function uuid(n: number): string {
  return (
    "00000000-0000-4000-8000-" +
    String(n).padStart(12, "0")
  );
}

export function makeQuotedDraft(overrides: Record<string, any> = {}) {
  return {
    id: uuid(101),
    customerPhone: CUSTOMER_PHONE,
    service: "proposal_writing",
    state: "draft",
    declarationAcceptedAt: new Date("2026-06-01T08:00:00.000Z"),
    university: "دانشگاه علوم پزشکی تهران",
    degree: "professional_doctorate",
    major: "medicine",
    title: "عنوان پیشنهادی",
    rush: false,
    quoteVersion: 1,
    totalStars: 800,
    depositStars: 400,
    finalPaymentStars: 400,
    acceptedAt: null,
    deadlineAt: null,
    readyAt: null,
    deadlineMissedAt: null,
    cancelledAt: null,
    createdAt: new Date("2026-06-01T08:00:00.000Z"),
    updatedAt: new Date("2026-06-01T08:00:00.000Z"),
    ...overrides,
  };
}

export function makeUnquotedRushDraft(overrides: Record<string, any> = {}) {
  return makeQuotedDraft({
    id: uuid(102),
    rush: null,
    quoteVersion: null,
    totalStars: null,
    depositStars: null,
    finalPaymentStars: null,
    ...overrides,
  });
}

export interface WorldOptions {
  initialNow?: Date;
  orders?: any[];
  invoices?: any[];
  concurrentTransactions?: boolean;
}

export function createTicket04World(options: WorldOptions = {}) {
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const gateway = new RecordingGateway();
  const ordersRepository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const pricingRepository = new FakePricingRepository(true);
  const scheduler = new FakeInvoiceScheduler();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();
  const deliverables = {
    async listVersions() {
      return [];
    },
    async currentVersion() {
      return null;
    },
  };

  for (const order of options.orders ?? []) ordersRepository.seed(order);
  for (const invoice of options.invoices ?? []) {
    paymentsRepository.seedInvoice(invoice);
  }

  const pricing = createPricing({
    repository: pricingRepository,
    clock,
    invoiceLimits: { minStars: 1, maxStars: 10_000 },
  } as any);
  const orders = createOrders({
    repository: ordersRepository,
    pricing,
    clock,
    idSource,
  });
  const payments = createPayments({ repository: paymentsRepository, clock });

  const scope = {
    customers,
    conversations,
    orders,
    payments,
    deliverables,
    scheduler,
  } as any;

  let queue: Promise<unknown> = Promise.resolve();
  const uow = {
    run<T>(work: (current: typeof scope) => Promise<T>): Promise<T> {
      if (options.concurrentTransactions) {
        return work(scope);
      }
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const paymentsSnapshot = paymentsRepository.snapshot();
        const pricingSnapshot = pricingRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          pricingRepository.restore(pricingSnapshot);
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

  function buildOperations() {
    return createOperations({
      uow,
      gateway,
      clock,
      idSource,
      managerChatId: "900001",
    } as any);
  }

  return {
    clock,
    idSource,
    gateway,
    ordersRepository,
    paymentsRepository,
    pricingRepository,
    scheduler,
    conversations,
    customers,
    deliverables,
    orders,
    payments,
    uow,
    operations: buildOperations(),
  };
}

export function restartOperations(
  world: ReturnType<typeof createTicket04World>,
) {
  world.operations = createOperations({
    uow: world.uow,
    gateway: world.gateway,
    clock: world.clock,
    idSource: world.idSource,
    managerChatId: "900001",
  } as any);
  return world;
}

export function removePricingPointer(
  world: ReturnType<typeof createTicket04World>,
) {
  world.pricingRepository.setCurrent(null);
}

export function bindCustomer(
  world: ReturnType<typeof createTicket04World>,
  order: any,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  world.customers.bind(chatId, userId, order.customerPhone);
}

let updateCounter = 0;
export function nextUpdateId() {
  updateCounter += 1;
  return updateCounter;
}

export function sendCallback(
  world: ReturnType<typeof createTicket04World>,
  data: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  return world.operations.handleUpdate({
    updateId: nextUpdateId(),
    kind: "callback_query",
    chatId,
    userId,
    data,
  } as any);
}

export function sendCustomerMessage(
  world: ReturnType<typeof createTicket04World>,
  text: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  return world.operations.handleUpdate({
    updateId: nextUpdateId(),
    kind: "message",
    chatId,
    userId,
    text,
  } as any);
}

export function sendSuccessfulPayment(
  world: ReturnType<typeof createTicket04World>,
  input: {
    invoicePayload: string;
    totalAmount: number;
    chargeId: string;
    providerChargeId: string;
    currency?: string;
    chatId?: string;
    userId?: string;
  },
) {
  return world.operations.handleUpdate({
    updateId: nextUpdateId(),
    kind: "successful_payment",
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    telegramPaymentChargeId: input.chargeId,
    providerPaymentChargeId: input.providerChargeId,
  } as any);
}

export async function runDueJobs(
  world: ReturnType<typeof createTicket04World>,
  now: Date = world.clock.now(),
): Promise<number> {
  return world.scheduler.runDue(now, async (job: any) => {
    await world.operations.handleJob(job);
  });
}

export function invoiceEnsureJobs(
  world: ReturnType<typeof createTicket04World>,
  orderId: string,
  purpose = "deposit",
) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.kind === "invoice.ensure" &&
      job.dedupeKey === "invoice:" + purpose + ":" + orderId + ":ensure",
  );
}

export function invoicesFor(
  world: ReturnType<typeof createTicket04World>,
  orderId: string,
  purpose = "deposit",
) {
  return world.paymentsRepository
    .invoicesForOrder(orderId)
    .filter((invoice: any) => invoice.purpose === purpose);
}

export function allUrlButtons(messages: any[]): any[] {
  const buttons: any[] = [];
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value.url === "string") buttons.push(value);
    for (const child of Object.values(value)) visit(child);
  };
  for (const message of messages) visit(message.replyMarkup);
  return buttons;
}

export function messageJobsContaining(
  world: ReturnType<typeof createTicket04World>,
  needle: string,
) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.kind === "telegram.send_message" &&
      JSON.stringify(job.payload ?? {}).includes(needle),
  );
}

export function messageJobsForInvoiceLink(
  world: ReturnType<typeof createTicket04World>,
  url: string,
) {
  return messageJobsContaining(world, url);
}

export function messagesWithUrl(
  world: ReturnType<typeof createTicket04World>,
  url: string,
) {
  return world.gateway.messages.filter((message: any) =>
    allUrlButtons([message]).some((button) => button.url === url),
  );
}

export function paymentMessagesFor(
  world: ReturnType<typeof createTicket04World>,
  invoice: any,
) {
  return messagesWithUrl(world, invoice.telegramInvoiceLink);
}

export function invoiceLinkAmounts(
  world: ReturnType<typeof createTicket04World>,
): number[] {
  return world.gateway.invoiceLinks.map((input: any) =>
    (input.prices ?? []).reduce(
      (sum: number, price: any) => sum + price.amount,
      0,
    ),
  );
}

export function invoiceLinkPayloads(
  world: ReturnType<typeof createTicket04World>,
): string[] {
  return world.gateway.invoiceLinks.map((input: any) => input.payload);
}
