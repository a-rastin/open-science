import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  ACCEPT_TIME,
  DEFAULT_IP,
  FLASH_COOKIE,
  FakeOrdersRepository,
  FakePaymentsRepository,
  FakeScheduler,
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
  postForm,
} from "./spec-03-ticket-04-harness";
import {
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
} from "./spec-03-ticket-02-harness";

export {
  ACCEPT_TIME,
  DEFAULT_IP,
  FLASH_COOKIE,
  FakeIdSource,
  FakeOneTimeCodeSource,
  FakeOrdersRepository,
  FakePaymentsRepository,
  FakeScheduler,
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
  postForm,
};

export const NOW = new Date("2026-06-15T12:00:00.000Z");
export const LATER = new Date("2026-06-15T13:00:00.000Z");
export const CUSTOMER_PHONE = "+989121234567";
export const OTHER_CUSTOMER_PHONE = "+989120000002";
export const CHAT = "chat-1";
export const USER_ID = "telegram-user-1";

export const MANAGER_STATES = [
  "draft",
  "awaiting_acceptance",
  "in_progress",
  "awaiting_final_payment",
] as const;
export const NON_CANCELLABLE_STATES = [
  "delivered",
  "in_revision",
  "cancelled",
] as const;
export const ALL_STATES = [...MANAGER_STATES, ...NON_CANCELLABLE_STATES] as const;

export function makePayment(overrides: Record<string, any> = {}) {
  return {
    id: "payment-1",
    orderId: "order-1",
    revisionRequestId: null,
    purpose: "deposit",
    amountStars: 400,
    telegramPaymentChargeId: "tg-charge-1",
    providerPaymentChargeId: "provider-charge-1",
    telegramUserId: USER_ID,
    paidAt: NOW,
    appliedAt: NOW,
    refundedAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

export function makeStateOrder(state: string, overrides: Record<string, any> = {}) {
  return makeOrder({
    id: `order-${state}`,
    customerPhone: CUSTOMER_PHONE,
    state,
    title: `عنوان ${state}`,
    university: "دانشگاه علوم پزشکی تهران",
    degree: "professional_doctorate",
    major: "medicine",
    rush: false,
    totalStars: 800,
    depositStars: 400,
    finalPaymentStars: 400,
    acceptedAt:
      state === "draft" || state === "awaiting_acceptance"
        ? null
        : new Date("2026-06-01T09:00:00.000Z"),
    deadlineAt:
      state === "draft" || state === "awaiting_acceptance"
        ? null
        : new Date("2026-06-25T09:00:00.000Z"),
    readyAt:
      state === "awaiting_final_payment" ||
      state === "delivered" ||
      state === "in_revision"
        ? new Date("2026-06-10T09:00:00.000Z")
        : null,
    deadlineMissedAt: null,
    cancelledAt:
      state === "cancelled" ? new Date("2026-06-12T09:00:00.000Z") : null,
    ...overrides,
  });
}

export class FakeConversationStore {
  rows = new Map<string, any>();
  failNextClear = false;
  clearCalls = 0;

  snapshot() {
    return new Map(
      [...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]),
    );
  }

  restore(snapshot: Map<string, any>) {
    this.rows = snapshot;
  }

  private maybeFailClear() {
    if (!this.failNextClear) return;
    this.failNextClear = false;
    throw new Error("simulated conversation clear failure");
  }

  async get(chatId: string) {
    const row = this.rows.get(chatId);
    return row ? structuredClone(row) : null;
  }

  async save(conversation: any) {
    const chatId = conversation.chatId ?? conversation.chat_id;
    this.rows.set(chatId, structuredClone({ ...conversation, chatId }));
  }

  async clear(chatId: string) {
    this.clearCalls += 1;
    this.maybeFailClear();
    this.rows.delete(chatId);
  }

  async clearByDraftOrderId(orderId: string) {
    this.clearCalls += 1;
    this.maybeFailClear();
    for (const [chatId, row] of this.rows) {
      if (row.draftOrderId === orderId) {
        this.rows.set(chatId, { ...row, step: null, draftOrderId: null });
      }
    }
  }

  async clearDraftByOrderId(orderId: string) {
    return this.clearByDraftOrderId(orderId);
  }

  async clearDraftForOrder(orderId: string) {
    return this.clearByDraftOrderId(orderId);
  }

  async clearForOrder(orderId: string) {
    return this.clearByDraftOrderId(orderId);
  }

  async clearDraft(orderIdOrChatId: string) {
    if (this.rows.has(orderIdOrChatId)) {
      this.clearCalls += 1;
      this.maybeFailClear();
      const row = this.rows.get(orderIdOrChatId);
      this.rows.set(orderIdOrChatId, {
        ...row,
        step: null,
        draftOrderId: null,
      });
      return;
    }
    return this.clearByDraftOrderId(orderIdOrChatId);
  }

  async findByDraftOrderId(orderId: string) {
    for (const row of this.rows.values()) {
      if (row.draftOrderId === orderId) return structuredClone(row);
    }
    return null;
  }

  async findByDraftOrder(orderId: string) {
    return this.findByDraftOrderId(orderId);
  }

  async list() {
    return [...this.rows.values()].map((row) =>
      structuredClone({ chatId: row.chatId, ...row }),
    );
  }

  async listAll() {
    return this.list();
  }
}

export class FakeCustomers {
  byChat = new Map<string, string>();
  byUser = new Map<string, string>();

  bind(chatId: string, telegramUserId: string, phone = CUSTOMER_PHONE) {
    this.byChat.set(chatId, phone);
    this.byUser.set(telegramUserId, phone);
  }

  async requireByChat(chatId: string) {
    const phone = this.byChat.get(chatId);
    if (!phone) {
      const error = new Error("شمارهٔ موبایل تأیید نشده است.");
      (error as any).code = "CUSTOMER_UNVERIFIED";
      throw error;
    }
    return { phone };
  }

  async resolveByTelegramUser(telegramUserId: string) {
    const phone = this.byUser.get(telegramUserId);
    return phone ? { phone } : null;
  }

  async findChatByPhone(phone: string) {
    for (const [chatId, boundPhone] of this.byChat.entries()) {
      if (boundPhone === phone) return chatId;
    }
    return null;
  }
}

export class FakeGateway {
  messages: any[] = [];
  invoiceLinks: any[] = [];
  preCheckoutAnswers: any[] = [];
  refundCalls: any[] = [];

  async sendMessage(input: any) {
    this.messages.push({
      kind: "send",
      chatId: input.chatId,
      text: input.text,
      replyMarkup: input.replyMarkup ? structuredClone(input.replyMarkup) : undefined,
    });
    return { messageId: this.messages.length };
  }

  async createInvoiceLink(input: any) {
    this.invoiceLinks.push(structuredClone(input));
    return `https://t.me/$invoice-${this.invoiceLinks.length}`;
  }

  async answerPreCheckoutQuery(input: any) {
    this.preCheckoutAnswers.push(structuredClone(input));
  }

  async refundStarPayment(input: any) {
    this.refundCalls.push(structuredClone(input));
    return true;
  }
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
  const clock = createClock(options.initialNow ?? NOW);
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

export function cancelPath(orderId: string): string {
  return `/manager/orders/${encodeURIComponent(orderId)}/cancel`;
}

export function postCancel(
  world: ReturnType<typeof createWorld>,
  rawSessionToken: string,
  orderId: string,
  csrfToken?: string,
) {
  const fields: Record<string, string> = {};
  if (csrfToken !== undefined) fields.csrf_token = csrfToken;
  return postForm(world.app, cancelPath(orderId), fields, {
    cookie: `${SESSION_COOKIE}=${rawSessionToken}`,
  });
}

export async function cancelOrderAsManager(
  world: ReturnType<typeof createWorld>,
  orderId: string,
) {
  return (world.operations as any).cancelOrder(orderId);
}

export function preCheckoutUpdate(
  world: ReturnType<typeof createWorld>,
  input: {
    invoicePayload: string;
    totalAmount: number;
    userId?: string;
    chatId?: string;
    currency?: string;
    preCheckoutQueryId?: string;
  },
) {
  return {
    updateId: 1,
    kind: "pre_checkout_query",
    chatId: input.chatId ?? CHAT,
    userId: input.userId ?? USER_ID,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    preCheckoutQueryId: input.preCheckoutQueryId ?? "pcq-1",
  };
}

export function sendCallback(
  world: ReturnType<typeof createWorld>,
  data: string,
  chatId = CHAT,
  userId = USER_ID,
) {
  return world.operations.handleUpdate({
    updateId: 1,
    kind: "callback_query",
    chatId,
    userId,
    data,
  });
}
