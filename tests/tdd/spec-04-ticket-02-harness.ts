import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import {
  DomainError,
  createOrders,
  createPricing,
} from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createDeliverables } from "../../src/modules/deliverables/index";
import {
  DEFAULT_IP,
  FakeConversationStore,
  FakeCustomers as BaseFakeCustomers,
  FakeDeliverablesRepository,
  FakeGateway as BaseFakeGateway,
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  FakeOrdersRepository,
  FakePaymentsRepository as BaseFakePaymentsRepository,
  FakeScheduler,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cleanupCreatedTempDirs,
  cleanupStaleTempFiles,
  cookieValue,
  createClock,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  makeOrder,
  makeStateOrder,
  makeTempDir,
  postForm,
  postUpload,
  validPackageEntries,
  buildZip,
} from "./spec-04-ticket-01-harness";

export {
  DEFAULT_IP,
  DomainError,
  FakeConversationStore,
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  FakeOrdersRepository,
  FakeScheduler,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  buildZip,
  cleanupCreatedTempDirs,
  cleanupStaleTempFiles,
  cookieValue,
  createClock,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  makeOrder,
  makeStateOrder,
  makeTempDir,
  postForm,
  postUpload,
  validPackageEntries,
};

export const NOW = new Date("2026-06-15T12:00:00.000Z");
export const LATER = new Date("2026-06-15T13:00:00.000Z");
export const FLASH_COOKIE = "os_manager_flash";
export const DELIVERY_CHAT_ID = "-100900002";
export const PACKAGE_FILE_NAME = "proposal.zip";
export const CUSTOMER_CHAT = "customer-chat-1";
export const CUSTOMER_USER = "customer-user-1";
export const READY_NOTICE_TEXT = "پروپوزال شما آماده است!";
export const FINAL_PAYMENT_LABEL = "پرداخت تسویه";
export const ALL_ORDER_STATES = [
  "draft",
  "awaiting_acceptance",
  "in_progress",
  "awaiting_final_payment",
  "delivered",
  "in_revision",
  "cancelled",
] as const;

export class FakeGateway extends BaseFakeGateway {
  createInvoiceLinkError: Error | null = null;
  sendMessageError: Error | null = null;
  sendMessageFailuresRemaining = 0;
  createInvoiceLinkAttempts = 0;

  async sendMessage(input: any) {
    if (this.sendMessageFailuresRemaining > 0) {
      this.sendMessageFailuresRemaining -= 1;
      throw this.sendMessageError ?? new Error("Telegram is unavailable");
    }
    if (this.sendMessageError) throw this.sendMessageError;
    return super.sendMessage(input);
  }

  async createInvoiceLink(input: any) {
    this.createInvoiceLinkAttempts += 1;
    if (this.createInvoiceLinkError) throw this.createInvoiceLinkError;
    return super.createInvoiceLink(input);
  }
}

export class FakePaymentsRepository extends BaseFakePaymentsRepository {
  failNextInvoiceInsert = false;
  insertInvoiceAttempts = 0;

  async insertInvoice(invoice: any) {
    this.insertInvoiceAttempts += 1;
    if (this.failNextInvoiceInsert) {
      this.failNextInvoiceInsert = false;
      throw new Error("simulated invoice insert failure");
    }
    return super.insertInvoice(invoice);
  }

  allInvoices(): any[] {
    return [...this.invoices.values()].map((invoice: any) => structuredClone(invoice));
  }

  invoicesForOrder(orderId: string): any[] {
    return this.allInvoices().filter((invoice) => invoice.orderId === orderId);
  }
}

export class FakeCustomers extends BaseFakeCustomers {
  private chatsForPhone(phone: string): string[] {
    const chats: string[] = [];
    for (const [chatId, boundPhone] of this.byChat.entries()) {
      if (boundPhone === phone) chats.push(chatId);
    }
    return chats;
  }

  findChatIdByPhone(phone: string): string | null {
    return this.chatsForPhone(phone)[0] ?? null;
  }

  async findChatByPhone(phone: string) {
    return this.findChatIdByPhone(phone);
  }

  async getChatIdByPhone(phone: string) {
    return this.findChatIdByPhone(phone);
  }

  async getChatIdForPhone(phone: string) {
    return this.findChatIdByPhone(phone);
  }

  async findChatIdForPhone(phone: string) {
    return this.findChatIdByPhone(phone);
  }

  async resolveChatByPhone(phone: string) {
    const chatId = this.findChatIdByPhone(phone);
    return chatId ? { chatId } : null;
  }

  async resolveByPhone(phone: string) {
    return this.resolveChatByPhone(phone);
  }

  async requireByPhone(phone: string) {
    const chatId = this.findChatIdByPhone(phone);
    if (!chatId) {
      const error = new Error("شمارهٔ موبایل تأیید نشده است.");
      (error as any).code = "CUSTOMER_UNVERIFIED";
      throw error;
    }
    return { chatId };
  }

  async listChatIdsByPhone(phone: string) {
    return this.chatsForPhone(phone);
  }
}

export function makeRef(overrides: Record<string, any> = {}) {
  return {
    chatId: DELIVERY_CHAT_ID,
    messageId: 1,
    fileId: "tg-file-1",
    fileUniqueId: "tg-unique-1",
    fileName: PACKAGE_FILE_NAME,
    fileSize: 2048,
    ...overrides,
  };
}

export function makeInvoice(orderId: string, overrides: Record<string, any> = {}) {
  const id = overrides.id ?? `invoice-${orderId}-final`;
  return {
    id,
    orderId,
    revisionRequestId: null,
    purpose: "final_payment",
    amountStars: 400,
    payload: `os:invoice:${id}`,
    telegramInvoiceLink: `https://t.me/$${id}`,
    createdAt: NOW,
    ...overrides,
  };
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
  const tempDir = makeTempDir();
  const env = {
    ...VALID_ENV,
    TELEGRAM_DELIVERY_CHAT_ID: DELIVERY_CHAT_ID,
    TEMP_DIR: tempDir,
    ...(options.env ?? {}),
  };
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
  const deliverablesRepository = new FakeDeliverablesRepository();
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
  const deliverables = createDeliverables({
    repository: deliverablesRepository,
    gateway,
    clock,
    idSource,
    deliveryChatId: config.telegramDeliveryChatId,
  } as any);

  const scope = {
    customers,
    conversations,
    orders,
    payments,
    deliverables,
    scheduler,
  };

  let queue: Promise<unknown> = Promise.resolve();
  const uow = {
    run<T>(work: (current: typeof scope) => Promise<T>): Promise<T> {
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const paymentsSnapshot = paymentsRepository.snapshot();
        const deliverablesSnapshot = deliverablesRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          deliverablesRepository.restore(deliverablesSnapshot);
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

  const operations = createOperations({ uow, gateway, clock, idSource } as any);
  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
    orders,
    payments,
    deliverables,
    operations,
  } as any);

  return {
    app,
    config,
    tempDir,
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    gateway,
    managerAuth,
    ordersRepository,
    paymentsRepository,
    deliverablesRepository,
    scheduler,
    conversations,
    customers,
    orders,
    payments,
    deliverables,
    uow,
    operations,
  };
}

export async function loggedInWorld(options: WorldOptions = {}) {
  const world = createWorld(options);
  const login = await loginViaHttp(world as any);
  return { world, login };
}

export function bindOrderCustomer(
  world: ReturnType<typeof createWorld>,
  order: any,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  world.customers.bind(chatId, userId, order.customerPhone);
}

export async function uploadOrderDeliverable(
  world: ReturnType<typeof createWorld>,
  orderId: string,
  ref: any = makeRef(),
) {
  const upload = (world.operations as any)?.uploadDeliverable;
  if (typeof upload !== "function") {
    throw new Error("Operations.uploadDeliverable is not implemented");
  }
  return upload.call(world.operations, orderId, ref);
}

export function invoicesForOrder(
  world: ReturnType<typeof createWorld>,
  orderId: string,
) {
  return world.paymentsRepository.invoicesForOrder(orderId);
}

export function collectButtons(messages: any[]): any[] {
  const buttons: any[] = [];
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value.text === "string") buttons.push(value);
    for (const child of Object.values(value)) visit(child);
  };
  for (const message of messages) visit(message.replyMarkup);
  return buttons;
}

export function hasButtonLabel(messages: any[], label: string): boolean {
  return collectButtons(messages).some((button) => button.text === label);
}

export function findButtonData(messages: any[], label: string): string {
  const button = collectButtons(messages).find((candidate) => candidate.text === label);
  if (!button) {
    throw new Error(
      `button "${label}" not found; labels=${JSON.stringify(collectButtons(messages).map((b) => b.text))}`,
    );
  }
  const data = button.callback_data ?? button.callbackData ?? button.data;
  if (typeof data !== "string") {
    throw new Error(`button "${label}" has no callback data`);
  }
  return data;
}

export function findButtonDataContaining(messages: any[], substring: string): string {
  const button = collectButtons(messages).find((candidate) => {
    const data = candidate.callback_data ?? candidate.callbackData ?? candidate.data;
    return typeof data === "string" && data.includes(substring);
  });
  if (!button) {
    throw new Error(
      `no button callback data contains "${substring}"; labels=${JSON.stringify(collectButtons(messages).map((b) => b.text))}`,
    );
  }
  const data = button.callback_data ?? button.callbackData ?? button.data;
  return data as string;
}

export function findUrlButtons(messages: any[], label?: string): any[] {
  return collectButtons(messages).filter(
    (button) =>
      typeof button.url === "string" &&
      (label === undefined || button.text === label),
  );
}

export function messagesWithText(
  world: ReturnType<typeof createWorld>,
  needle: string,
): any[] {
  return world.gateway.messages.filter(
    (message: any) => typeof message.text === "string" && message.text.includes(needle),
  );
}

export function readyNoticeMessages(world: ReturnType<typeof createWorld>): any[] {
  return messagesWithText(world, READY_NOTICE_TEXT);
}

export function readyNoticeJobs(
  world: ReturnType<typeof createWorld>,
  orderId: string,
): any[] {
  return world.scheduler.jobs.filter(
    (job: any) => job.dedupeKey === `order:${orderId}:ready`,
  );
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function toPersianDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

export function sendCustomerMessage(
  world: ReturnType<typeof createWorld>,
  text: string,
  chatId = CUSTOMER_CHAT,
) {
  return world.operations.handleUpdate({
    updateId: 1,
    kind: "message",
    chatId,
    userId: CUSTOMER_USER,
    text,
  });
}

export function sendCustomerCallback(
  world: ReturnType<typeof createWorld>,
  data: string,
  chatId = CUSTOMER_CHAT,
) {
  return world.operations.handleUpdate({
    updateId: 1,
    kind: "callback_query",
    chatId,
    userId: CUSTOMER_USER,
    data,
  });
}

export async function openOrderDetailFromMyOrders(
  world: ReturnType<typeof createWorld>,
  orderId: string,
): Promise<any[]> {
  const listMark = world.gateway.messages.length;
  await sendCustomerMessage(world, "سفارش‌های من");
  const listMessages = world.gateway.messages.slice(listMark);
  const detailData = findButtonDataContaining(listMessages, orderId);
  const detailMark = world.gateway.messages.length;
  await sendCustomerCallback(world, detailData);
  return world.gateway.messages.slice(detailMark);
}

export async function findMyOrdersAction(
  world: ReturnType<typeof createWorld>,
  orderId: string,
  actionLabel: string,
): Promise<string> {
  const detailMessages = await openOrderDetailFromMyOrders(world, orderId);
  return findButtonData(detailMessages, actionLabel);
}

export async function runDueTelegramJobs(
  world: ReturnType<typeof createWorld>,
  now: Date = world.clock.now(),
): Promise<number> {
  const operations: any = world.operations;
  const notifications: any = (world as any).notifications;
  const handlerNames = [
    "handleJob",
    "handleTelegramJob",
    "handleTelegramMessageJob",
    "handleReadyNoticeJob",
    "processJob",
    "runJob",
    "dispatchJob",
  ];
  let source: any = null;
  let handlerName: string | null = null;
  for (const candidate of [operations, notifications]) {
    if (!candidate) continue;
    for (const name of handlerNames) {
      if (typeof candidate[name] === "function") {
        source = candidate;
        handlerName = name;
        break;
      }
    }
    if (handlerName) break;
  }

  if (!handlerName) {
    if (notifications && typeof notifications.flush === "function") {
      await notifications.flush();
      return world.scheduler.jobs.filter((job: any) => job.status === "done").length;
    }
    throw new Error(
      "Telegram send_message job handler is not implemented (expected Operations.handleJob or equivalent)",
    );
  }

  return world.scheduler.runDue(now, async (job: any) => {
    if (
      job.kind !== "telegram.send_message" &&
      job.kind !== "telegram.send_document"
    ) {
      throw new Error(`unexpected job kind: ${job.kind}`);
    }
    await source[handlerName!](job);
  });
}
