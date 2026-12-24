import { parseConfig } from "../../src/app/config";
import { createOperations } from "../../src/app/operations/index";
import { createServer } from "../../src/app/server";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  DEFAULT_IP,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  MANAGER_CHAT_ID,
  SESSION_COOKIE,
  VALID_ENV,
  createClock,
  getWithSession,
  header,
  loginViaHttp,
} from "./spec-03-ticket-02-harness";
import { FakeIdSource } from "./spec-03-ticket-01-harness";
import {
  FRESH_VERSION_ONE,
  ORDINARY_XTR_LIMITS,
  PRICE_NOW,
  SPEC_09_DEGREES,
  FakeSpec09Gateway,
  persianDigits,
  stripTags,
  uuid,
  type PriceVersionRow,
} from "./spec-09-ticket-01-harness";
import {
  Spec09Ticket02PricingRepository,
  getPricesForm,
  postPricesRaw,
  validTicket02Entries,
} from "./spec-09-ticket-02-harness";

export {
  FRESH_VERSION_ONE,
  MANAGER_CHAT_ID,
  ORDINARY_XTR_LIMITS,
  PRICE_NOW,
  SESSION_COOKIE,
  SPEC_09_DEGREES,
  getPricesForm,
  header,
  persianDigits,
  postPricesRaw,
  stripTags,
  uuid,
  validTicket02Entries,
};

export const NOW = PRICE_NOW;
export const CUSTOMER_CHAT = "customer-chat-1";
export const CUSTOMER_USER = "customer-user-1";
export const CUSTOMER_PHONE = "+989120000401";
export const OTHER_CUSTOMER_CHAT = "customer-chat-2";
export const OTHER_CUSTOMER_USER = "customer-user-2";
export const OTHER_CUSTOMER_PHONE = "+989120000402";

export const DECLARATION_ACCEPT_TEXT = "متن را خوانده و مفاد آن را می‌پذیرم";
export const SHOP_PAUSED_NOTICE = "ثبت سفارش جدید موقتاً متوقف است.";
export const PRICING_UNAVAILABLE_TEXT = "قیمت‌ها در دسترس نیستند.";
export const UNIVERSITY_PROMPT = "نام دانشگاه محل تحصیل خود را وارد کنید";

const ACTIVE_STATES = [
  "draft",
  "awaiting_acceptance",
  "in_progress",
  "awaiting_final_payment",
];

const ORDER_STATES = [
  ...ACTIVE_STATES,
  "delivered",
  "in_revision",
  "cancelled",
];

function domainError(code: string, message: string): Error {
  const error = new Error(message);
  (error as any).code = code;
  return error;
}

export class Spec09Ticket04PricingRepository extends Spec09Ticket02PricingRepository {
  onLockCurrentForShare: (() => Promise<void>) | null = null;
  events: string[] = [];

  async lockCurrentForShare() {
    this.events.push("lockCurrentForShare");
    if (this.onLockCurrentForShare) {
      const hook = this.onLockCurrentForShare;
      this.onLockCurrentForShare = null;
      await hook();
    }
    return super.lockCurrentForShare();
  }

  async getVersion(version: number) {
    this.events.push(`getVersion:${version}`);
    return super.getVersion(version);
  }

  async commitPublication(version: PriceVersionRow) {
    this.events.push(`commitPublication:${version.version}`);
    return super.commitPublication(version);
  }
}

export class Spec09Ticket04OrdersRepository {
  rows = new Map<string, any>();

  snapshot() {
    return new Map(
      [...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]),
    );
  }

  restore(snapshot: Map<string, any>) {
    this.rows = new Map(
      [...snapshot.entries()].map(([id, row]) => [id, structuredClone(row)]),
    );
  }

  private validate(row: any) {
    if (row.service !== "proposal_writing") {
      throw new Error("orders.service must be proposal_writing");
    }
    if (!ORDER_STATES.includes(row.state)) {
      throw new Error(`invalid order state: ${row.state}`);
    }
    if (!row.declarationAcceptedAt) {
      throw new Error("declarationAcceptedAt is required");
    }
    const quote = [row.totalStars, row.depositStars, row.finalPaymentStars];
    if (quote.some((value) => value !== null && value !== undefined)) {
      if (quote.some((value) => !Number.isInteger(value) || value <= 0)) {
        throw new Error("quote values must be positive whole Stars");
      }
      if (row.totalStars !== row.depositStars + row.finalPaymentStars) {
        throw new Error("quote total must equal deposit plus final payment");
      }
      if (row.depositStars !== row.finalPaymentStars) {
        throw new Error("quote halves must be equal");
      }
    }
    if (row.state !== "draft" && row.state !== "cancelled") {
      for (const field of ["university", "degree", "major", "title"]) {
        if (row[field] === null || row[field] === undefined || row[field] === "") {
          throw new Error(`non-Draft order requires ${field}`);
        }
      }
      if (typeof row.rush !== "boolean") {
        throw new Error("non-Draft order requires rush");
      }
      if (quote.some((value) => value === null || value === undefined)) {
        throw new Error("non-Draft order requires complete frozen quote");
      }
    }
  }

  private assertActiveSlot(row: any) {
    if (!ACTIVE_STATES.includes(row.state)) return;
    for (const existing of this.rows.values()) {
      if (
        existing.id !== row.id &&
        existing.customerPhone === row.customerPhone &&
        ACTIVE_STATES.includes(existing.state)
      ) {
        throw domainError(
          "ORDER_ACTIVE_EXISTS",
          "سفارش فعال دیگری برای این مشتری وجود دارد.",
        );
      }
    }
  }

  async insert(row: any) {
    this.validate(row);
    this.assertActiveSlot(row);
    this.rows.set(row.id, structuredClone(row));
  }

  async update(row: any) {
    this.validate(row);
    const existing = this.rows.get(row.id);
    if (!existing) throw new Error("order not found");
    if (
      existing.customerPhone !== row.customerPhone ||
      existing.state !== row.state
    ) {
      this.assertActiveSlot(row);
    }
    this.rows.set(row.id, structuredClone(row));
  }

  async updateIfState(row: any, expectedState: string): Promise<boolean> {
    const existing = this.rows.get(row.id);
    if (!existing || existing.state !== expectedState) return false;
    await this.update(row);
    return true;
  }

  async lockById(id: string) {
    return this.getById(id);
  }

  async getById(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async findActiveByCustomer(customerPhone: string) {
    for (const row of this.rows.values()) {
      if (
        row.customerPhone === customerPhone &&
        ACTIVE_STATES.includes(row.state)
      ) {
        return structuredClone(row);
      }
    }
    return null;
  }

  async listByCustomer(customerPhone: string) {
    return [...this.rows.values()]
      .filter((row) => row.customerPhone === customerPhone)
      .map((row) => structuredClone(row));
  }

  async listAll() {
    return [...this.rows.values()].map((row) => structuredClone(row));
  }

  seed(row: any) {
    this.validate(row);
    this.rows.set(row.id, structuredClone(row));
  }
}

export class Spec09Ticket04ConversationStore {
  rows = new Map<string, any>();
  onLock: ((chatId: string) => Promise<void>) | null = null;
  lockCalls: string[] = [];

  snapshot() {
    return new Map(
      [...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]),
    );
  }

  restore(snapshot: Map<string, any>) {
    this.rows = new Map(
      [...snapshot.entries()].map(([id, row]) => [id, structuredClone(row)]),
    );
  }

  async get(chatId: string) {
    const row = this.rows.get(chatId);
    return row ? structuredClone(row) : null;
  }

  async lock(chatId: string) {
    this.lockCalls.push(chatId);
    if (this.onLock) {
      const hook = this.onLock;
      this.onLock = null;
      await hook(chatId);
    }
    return this.get(chatId);
  }

  async save(conversation: any) {
    const chatId = conversation.chatId ?? conversation.chat_id;
    this.rows.set(chatId, structuredClone({ ...conversation, chatId }));
  }

  async clear(chatId: string) {
    this.rows.delete(chatId);
  }

  async clearByDraftOrderId(orderId: string) {
    for (const [chatId, row] of this.rows) {
      if (row.draftOrderId === orderId) {
        this.rows.set(chatId, { ...row, step: null, draftOrderId: null });
      }
    }
  }
}

export class Spec09Ticket04Customers {
  byChat = new Map<string, string>();
  byUser = new Map<string, string>();

  bind(chatId: string, telegramUserId: string, phone = CUSTOMER_PHONE) {
    this.byChat.set(chatId, phone);
    this.byUser.set(telegramUserId, phone);
  }

  unbindChat(chatId: string) {
    this.byChat.delete(chatId);
  }

  async requireByChat(chatId: string) {
    const phone = this.byChat.get(chatId);
    if (!phone) {
      throw domainError(
        "CUSTOMER_UNVERIFIED",
        "برای استفاده از فروشگاه ابتدا شمارهٔ موبایل خود را تأیید کنید.",
      );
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

export class Spec09Ticket04Gateway {
  messages: any[] = [];

  async sendMessage(input: any) {
    this.messages.push({
      chatId: input.chatId,
      text: input.text,
      replyMarkup: input.replyMarkup
        ? structuredClone(input.replyMarkup)
        : undefined,
    });
    return { messageId: this.messages.length };
  }

  async createInvoiceLink(): Promise<never> {
    throw new Error("declaration intake must not create an invoice link");
  }

  async sendDocument(): Promise<never> {
    throw new Error("declaration intake must not send documents");
  }

  async answerPreCheckoutQuery(): Promise<never> {
    throw new Error("declaration intake must not answer pre-checkout queries");
  }

  async refundStarPayment(): Promise<never> {
    throw new Error("declaration intake must not refund payments");
  }
}

export class Spec09Ticket04Scheduler {
  jobs: any[] = [];

  snapshot() {
    return structuredClone(this.jobs);
  }

  restore(snapshot: any[]) {
    this.jobs = structuredClone(snapshot);
  }

  async schedule(job: any) {
    this.jobs.push(structuredClone(job));
  }
}

function createPaymentsRepositoryStub() {
  return {
    async insertInvoice() {},
    async getInvoiceForTarget() {
      return null;
    },
    async findInvoiceByPayload() {
      return null;
    },
    async insertPayment() {},
    async updatePayment() {},
    async getPaymentById() {
      return null;
    },
    async findPaymentByChargeId() {
      return null;
    },
    async listPaymentsByOrder() {
      return [];
    },
    async findApplied() {
      return null;
    },
  };
}

export interface Ticket04WorldOptions {
  rows?: PriceVersionRow[];
  currentVersion?: number | null;
  initialNow?: Date;
  concurrentTransactions?: boolean;
  env?: Record<string, string>;
}

export function createSpec09Ticket04World(options: Ticket04WorldOptions = {}) {
  const config = parseConfig({
    ...VALID_ENV,
    SESSION_TTL_SECONDS: "2678400",
    ...(options.env ?? {}),
  });
  const managerAuthRepository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const oneTimeCodeSource = new FakeOneTimeCodeSource();
  const appGateway = new FakeSpec09Gateway();
  const gateway = new Spec09Ticket04Gateway();
  const managerAuth = createManagerAuthentication({
    repository: managerAuthRepository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const pricingRepository = new Spec09Ticket04PricingRepository();
  if (options.rows !== undefined) {
    for (const row of options.rows) pricingRepository.seedVersion(row);
    pricingRepository.setCurrent(options.currentVersion ?? null);
  } else if (options.currentVersion !== null) {
    pricingRepository.seedVersion(FRESH_VERSION_ONE);
    pricingRepository.setCurrent(options.currentVersion ?? FRESH_VERSION_ONE.version);
  }
  const pricing = createPricing({
    repository: pricingRepository,
    clock,
    invoiceLimits: ORDINARY_XTR_LIMITS,
  } as any);
  const ordersRepository = new Spec09Ticket04OrdersRepository();
  const conversations = new Spec09Ticket04ConversationStore();
  const customers = new Spec09Ticket04Customers();
  const scheduler = new Spec09Ticket04Scheduler();
  const paymentsRepository = createPaymentsRepositoryStub();
  const payments = createPayments({
    repository: paymentsRepository as any,
    clock,
  });
  const orders = createOrders({
    repository: ordersRepository as any,
    pricing,
    clock,
    idSource,
  });
  const app = createServer({
    config,
    managerAuth,
    gateway: appGateway,
    clock,
    pricing,
    orders,
  } as any);
  const deliverables = {
    async listVersions() {
      return [];
    },
    async currentVersion() {
      return null;
    },
  };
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
      if (options.concurrentTransactions) return work(scope);
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const pricingSnapshot = pricingRepository.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          pricingRepository.restore(pricingSnapshot);
          conversations.restore(conversationsSnapshot);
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

  function buildOperations() {
    return createOperations({
      uow,
      gateway,
      clock,
      idSource,
      managerChatId: MANAGER_CHAT_ID,
    });
  }

  return {
    app,
    config,
    repository: managerAuthRepository,
    managerAuthRepository,
    managerAuth,
    clock,
    idSource,
    oneTimeCodeSource,
    appGateway,
    gateway,
    pricingRepository,
    pricing,
    ordersRepository,
    orders,
    conversations,
    customers,
    scheduler,
    paymentsRepository,
    payments,
    deliverables,
    uow,
    operations: buildOperations(),
    restartOperations() {
      this.operations = buildOperations();
      return this.operations;
    },
  };
}

export type Ticket04World = ReturnType<typeof createSpec09Ticket04World>;

export function restartOperations(world: Ticket04World) {
  return world.restartOperations();
}

export async function loginSpec09Ticket04World(
  options: Ticket04WorldOptions = {},
) {
  const world = createSpec09Ticket04World(options);
  const login = await loginViaHttp(world as any);
  return {
    world,
    login,
    cookie: `${SESSION_COOKIE}=${login.rawSessionToken}`,
  };
}

export async function publishPricesViaDashboard(
  world: Ticket04World,
  rawSessionToken: string,
  cookie: string,
  overrides: Parameters<typeof validTicket02Entries>[1] = {},
) {
  const { form } = await getPricesForm(world, rawSessionToken);
  const response = await postPricesRaw(
    world,
    validTicket02Entries(form, overrides),
    { cookie },
  );
  if (response.statusCode !== 303) {
    throw new Error(
      `expected dashboard price publication 303, got ${response.statusCode}: ${response.body}`,
    );
  }
  return response;
}

export async function suspendAllDegrees(
  world: Ticket04World,
  rawSessionToken: string,
  cookie: string,
) {
  const disabled = Object.fromEntries(
    SPEC_09_DEGREES.map(({ prefix }) => [prefix, "0"]),
  );
  return publishPricesViaDashboard(world, rawSessionToken, cookie, {
    enabled: disabled,
  });
}

export async function enableAllDegrees(
  world: Ticket04World,
  rawSessionToken: string,
  cookie: string,
) {
  const enabled = Object.fromEntries(
    SPEC_09_DEGREES.map(({ prefix }) => [prefix, "1"]),
  );
  return publishPricesViaDashboard(world, rawSessionToken, cookie, {
    enabled,
  });
}

export function bindCustomer(
  world: Ticket04World,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
  phone = CUSTOMER_PHONE,
) {
  world.customers.bind(chatId, userId, phone);
}

export function bindOtherCustomer(world: Ticket04World) {
  world.customers.bind(
    OTHER_CUSTOMER_CHAT,
    OTHER_CUSTOMER_USER,
    OTHER_CUSTOMER_PHONE,
  );
}

let updateCounter = 0;

export function sendText(
  world: Ticket04World,
  text: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  updateCounter += 1;
  return world.operations.handleUpdate({
    updateId: updateCounter,
    kind: "message",
    chatId,
    userId,
    text,
  } as any);
}

export function sendCallback(
  world: Ticket04World,
  data: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  updateCounter += 1;
  return world.operations.handleUpdate({
    updateId: updateCounter,
    kind: "callback_query",
    chatId,
    userId,
    data,
  } as any);
}

export function messagesSince(world: Ticket04World, mark: number) {
  return world.gateway.messages.slice(mark);
}

export function combinedText(messages: any[]) {
  return messages.map((message) => message.text ?? "").join("\n");
}

export function collectButtons(messages: any[]) {
  const buttons: any[] = [];
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (
      typeof value.text === "string" &&
      (typeof value.callback_data === "string" ||
        typeof value.callbackData === "string" ||
        typeof value.data === "string")
    ) {
      buttons.push(value);
    }
    for (const child of Object.values(value)) visit(child);
  };
  for (const message of messages) visit(message.replyMarkup);
  return buttons;
}

function callbackDataOf(button: any): string {
  return button.callback_data ?? button.callbackData ?? button.data;
}

export function buttonLabels(messages: any[]) {
  return collectButtons(messages).map((button) => button.text);
}

export function hasButtonLabel(messages: any[], label: string) {
  return buttonLabels(messages).includes(label);
}

export function findButtonData(messages: any[], label: string) {
  const button = collectButtons(messages).find(
    (candidate) => candidate.text === label,
  );
  if (!button) {
    throw new Error(
      `button "${label}" not found; labels=${JSON.stringify(buttonLabels(messages))}`,
    );
  }
  return callbackDataOf(button);
}

export function combinedSurface(messages: any[]) {
  return messages
    .map(
      (message) =>
        `${message.text ?? ""}\n${
          message.replyMarkup ? JSON.stringify(message.replyMarkup) : ""
        }`,
    )
    .join("\n");
}

export function declarationAcceptButton(messages: any[]) {
  const buttons = collectButtons(messages);
  const byCallback = buttons.find(
    (button) => callbackDataOf(button) === "decl:accept",
  );
  if (byCallback) return callbackDataOf(byCallback);
  const byText = buttons.find(
    (button) =>
      button.text === "تایید" ||
      button.text === DECLARATION_ACCEPT_TEXT ||
      (typeof button.text === "string" && button.text.includes("می‌پذیرم")),
  );
  return byText ? callbackDataOf(byText) : null;
}

export function hasDeclarationAcceptance(messages: any[]) {
  return declarationAcceptButton(messages) !== null;
}

export function makeDraft(overrides: Record<string, any> = {}) {
  return {
    id: uuid(401),
    customerPhone: CUSTOMER_PHONE,
    service: "proposal_writing",
    state: "draft",
    declarationAcceptedAt: new Date("2026-06-01T08:00:00.000Z"),
    university: null,
    degree: null,
    major: null,
    title: null,
    rush: null,
    quoteVersion: null,
    totalStars: null,
    depositStars: null,
    finalPaymentStars: null,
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

export function makeQuotedDraft(overrides: Record<string, any> = {}) {
  return makeDraft({
    id: uuid(4401),
    university: "دانشگاه علوم پزشکی تهران",
    degree: "professional_doctorate",
    major: "medicine",
    title: "عنوان پیشنهادی",
    rush: true,
    quoteVersion: 1,
    totalStars: 950,
    depositStars: 475,
    finalPaymentStars: 475,
    ...overrides,
  });
}

export async function openShop(
  world: Ticket04World,
  options: {
    chatId?: string;
    userId?: string;
  } = {},
) {
  const chatId = options.chatId ?? CUSTOMER_CHAT;
  const userId = options.userId ?? CUSTOMER_USER;
  const mark = world.gateway.messages.length;
  await sendText(world, "فروشگاه", chatId, userId);
  return messagesSince(world, mark);
}

export async function acceptDeclaration(
  world: Ticket04World,
  options: {
    chatId?: string;
    userId?: string;
  } = {},
) {
  const chatId = options.chatId ?? CUSTOMER_CHAT;
  const userId = options.userId ?? CUSTOMER_USER;
  const shopMessages = await openShop(world, { chatId, userId });
  const data = declarationAcceptButton(shopMessages);
  if (!data) {
    throw new Error(
      `declaration acceptance button not found; messages=${JSON.stringify(shopMessages)}`,
    );
  }
  const mark = world.gateway.messages.length;
  await sendCallback(world, data, chatId, userId);
  return {
    data,
    shopMessages,
    acceptedMessages: messagesSince(world, mark),
  };
}

export async function resumeDraftFromShop(
  world: Ticket04World,
  options: {
    chatId?: string;
    userId?: string;
  } = {},
) {
  const chatId = options.chatId ?? CUSTOMER_CHAT;
  const userId = options.userId ?? CUSTOMER_USER;
  const shopMessages = await openShop(world, { chatId, userId });
  const resume = collectButtons(shopMessages).find(
    (button) => button.text === "ادامهٔ سفارش",
  );
  let resumeMessages: any[] = [];
  if (resume) {
    const mark = world.gateway.messages.length;
    await sendCallback(world, callbackDataOf(resume), chatId, userId);
    resumeMessages = messagesSince(world, mark);
  }
  return {
    shopMessages,
    resumeMessages,
    allMessages: [...shopMessages, ...resumeMessages],
  };
}
