import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createOperations } from "../../src/app/operations/index";

export const FIXED_NOW = new Date("2026-05-04T09:00:00.000Z");
export const LATER_NOW = new Date("2026-05-04T10:00:00.000Z");
export const CUSTOMER_PHONE = "+989121234567";
export const OTHER_CUSTOMER_PHONE = "+989120000002";
export const CHAT = "chat-1";
export const USER_ID = "telegram-user-1";
export const OTHER_USER_ID = "telegram-user-2";

export const ACTIVE_STATES = ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"];
export const ALL_STATES = [...ACTIVE_STATES, "delivered", "in_revision", "cancelled"];

export const STATE_LABELS: Record<string, string> = {
  draft: "پیش‌نویس",
  awaiting_acceptance: "در انتظار تأیید مدیر",
  in_progress: "در حال نگارش",
  awaiting_final_payment: "در انتظار تسویه",
  delivered: "تحویل‌شده",
  in_revision: "در حال بازنگری",
  cancelled: "لغوشده",
};

const MAJORS_BY_DEGREE: Record<string, string[]> = {
  professional_doctorate: ["medicine", "dentistry", "pharmacy"],
  clinical_specialty_doctorate: ["internal_medicine", "general_surgery"],
};

export class FakeOrdersRepository {
  rows = new Map<string, any>();

  snapshot() {
    return new Map([...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]));
  }

  restore(snapshot: Map<string, any>) {
    this.rows = snapshot;
  }

  private validate(row: any) {
    if (row.service !== "proposal_writing") {
      throw new Error("orders.service must be fixed to proposal_writing");
    }
    if (!ALL_STATES.includes(row.state)) {
      throw new Error(`invalid order state: ${row.state}`);
    }
    if (!row.declarationAcceptedAt) {
      throw new Error("declarationAcceptedAt is required");
    }
    if (row.degree !== null && row.degree !== undefined) {
      if (!(row.degree in MAJORS_BY_DEGREE)) {
        throw new Error(`invalid degree: ${row.degree}`);
      }
    }
    if (row.major !== null && row.major !== undefined) {
      if (!row.degree || !MAJORS_BY_DEGREE[row.degree]?.includes(row.major)) {
        throw new Error("major must be valid for degree");
      }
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
        const error = new Error("سفارش فعال دیگری برای این مشتری وجود دارد.");
        (error as any).code = "ORDER_ACTIVE_EXISTS";
        throw error;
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
    if (!this.rows.has(row.id)) throw new Error("order not found");
    this.assertActiveSlot(row);
    this.rows.set(row.id, structuredClone(row));
  }

  async getById(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async findActiveByCustomer(customerPhone: string) {
    for (const row of this.rows.values()) {
      if (row.customerPhone === customerPhone && ACTIVE_STATES.includes(row.state)) {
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

  seed(row: any) {
    this.validate(row);
    this.rows.set(row.id, structuredClone(row));
  }
}

export class FakePaymentsRepository {
  invoices = new Map<string, any>();
  payments = new Map<string, any>();

  snapshot() {
    return {
      invoices: new Map([...this.invoices.entries()].map(([id, row]) => [id, structuredClone(row)])),
      payments: new Map([...this.payments.entries()].map(([id, row]) => [id, structuredClone(row)])),
    };
  }

  restore(snapshot: any) {
    this.invoices = snapshot.invoices;
    this.payments = snapshot.payments;
  }

  async insertInvoice(invoice: any) {
    for (const existing of this.invoices.values()) {
      if (
        existing.purpose === invoice.purpose &&
        existing.orderId === invoice.orderId &&
        existing.revisionRequestId === invoice.revisionRequestId
      ) {
        throw new Error("one invoice per target and purpose");
      }
    }
    for (const existing of this.invoices.values()) {
      if (existing.payload === invoice.payload) {
        throw new Error("invoice payload must be unique");
      }
    }
    this.invoices.set(invoice.id, structuredClone(invoice));
  }

  async getInvoiceForTarget(target: any) {
    for (const invoice of this.invoices.values()) {
      if (
        invoice.purpose === target.purpose &&
        invoice.orderId === (target.orderId ?? null) &&
        invoice.revisionRequestId === (target.revisionRequestId ?? null)
      ) {
        return structuredClone(invoice);
      }
    }
    return null;
  }

  async findInvoiceByPayload(payload: string) {
    for (const invoice of this.invoices.values()) {
      if (invoice.payload === payload) return structuredClone(invoice);
    }
    return null;
  }

  validatePayment(payment: any, ignoreId?: string) {
    const observedZeroRevisionFee =
      payment.purpose === "revision_fee" &&
      payment.amountStars === 0 &&
      payment.appliedAt === null &&
      payment.refundedAt === null;
    if (
      typeof payment.amountStars !== "number" ||
      !Number.isInteger(payment.amountStars) ||
      (payment.amountStars <= 0 && !observedZeroRevisionFee)
    ) {
      throw new Error("payment amountStars must be a positive integer");
    }
    const isFee = payment.purpose === "revision_fee";
    const hasRevision =
      typeof payment.revisionRequestId === "string" &&
      payment.revisionRequestId.length > 0;
    if (isFee !== hasRevision) {
      throw new Error(
        "revisionRequestId must be set iff payment purpose is revision_fee",
      );
    }
    for (const existing of this.payments.values()) {
      if (existing.id === payment.id || existing.id === ignoreId) continue;
      if (existing.telegramPaymentChargeId === payment.telegramPaymentChargeId) {
        throw new Error("telegramPaymentChargeId must be unique");
      }
    }
    if (ignoreId === undefined) return;
    if (payment.appliedAt === null || payment.refundedAt !== null) return;
    for (const existing of this.payments.values()) {
      if (existing.id === payment.id || existing.id === ignoreId) continue;
      if (existing.appliedAt === null || existing.refundedAt !== null) continue;
      const conflict =
        payment.purpose === "revision_fee"
          ? existing.purpose === "revision_fee" &&
            existing.revisionRequestId === payment.revisionRequestId
          : existing.purpose === payment.purpose &&
            existing.orderId === payment.orderId;
      if (conflict) {
        throw new Error("only one applied unrefunded payment per target and purpose");
      }
    }
  }

  async insertPayment(payment: any) {
    this.validatePayment(payment);
    for (const existing of this.payments.values()) {
      if (existing.telegramPaymentChargeId === payment.telegramPaymentChargeId) {
        throw new Error("telegramPaymentChargeId must be unique");
      }
    }
    this.payments.set(payment.id, structuredClone(payment));
  }

  async updatePayment(payment: any) {
    if (!this.payments.has(payment.id)) throw new Error("Payment not found");
    this.validatePayment(payment, payment.id);
    this.payments.set(payment.id, structuredClone(payment));
  }

  async getPaymentById(paymentId: string) {
    const payment = this.payments.get(paymentId);
    return payment ? structuredClone(payment) : null;
  }

  async findPaymentByChargeId(chargeId: string) {
    for (const payment of this.payments.values()) {
      if (payment.telegramPaymentChargeId === chargeId) return structuredClone(payment);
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
        payment.revisionRequestId === (target.revisionRequestId ?? null)
      ) {
        return structuredClone(payment);
      }
    }
    return null;
  }
}

export class FakeConversationStore {
  rows = new Map<string, any>();

  snapshot() {
    return new Map([...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]));
  }

  restore(snapshot: Map<string, any>) {
    this.rows = snapshot;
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
    this.rows.delete(chatId);
  }
}

export class FakeCustomers {
  byChat = new Map<string, string>();
  byUser = new Map<string, string>();

  bind(chatId: string, phone: string, telegramUserId = USER_ID) {
    this.byChat.set(chatId, phone);
    this.byUser.set(telegramUserId, phone);
  }

  async resolveByChat(chatId: string) {
    const phone = this.byChat.get(chatId);
    return phone ? { phone } : null;
  }

  async requireByChat(chatId: string) {
    const phone = this.byChat.get(chatId);
    if (!phone) {
      const error = new Error("برای استفاده از فروشگاه ابتدا شمارهٔ موبایل خود را تأیید کنید.");
      (error as any).code = "CUSTOMER_UNVERIFIED";
      throw error;
    }
    return { phone };
  }

  async resolveByTelegramUser(telegramUserId: string) {
    const phone = this.byUser.get(telegramUserId);
    return phone ? { phone } : null;
  }
}

export class FakeGateway {
  messages: any[] = [];
  callbackAnswers: any[] = [];
  invoiceLinks: any[] = [];
  preCheckoutAnswers: any[] = [];

  get link() {
    return `https://t.me/$invoice-${this.invoiceLinks.length}`;
  }

  async sendMessage(input: any) {
    this.messages.push({
      kind: "send",
      chatId: input.chatId,
      text: input.text,
      replyMarkup: structuredClone(input.replyMarkup),
    });
    return { messageId: this.messages.length };
  }

  async editMessageText(input: any) {
    this.messages.push({
      kind: "edit",
      chatId: input.chatId,
      text: input.text,
      replyMarkup: structuredClone(input.replyMarkup),
    });
  }

  async answerCallbackQuery(input: any) {
    this.callbackAnswers.push(structuredClone(input));
  }

  async sendDocument(_input: any) {
    throw new Error("not used in spec-02-ticket-04 tests");
  }

  async createInvoiceLink(input: any) {
    this.invoiceLinks.push(structuredClone(input));
    return this.link;
  }

  async answerPreCheckoutQuery(input: any) {
    this.preCheckoutAnswers.push(structuredClone(input));
  }

  async refundStarPayment(_input: any) {
    throw new Error("not used in spec-02-ticket-04 tests");
  }

  async getMe() {
    return { username: "open_science_test_bot" };
  }
}

export class FakeScheduler {
  jobs: any[] = [];

  snapshot() {
    return structuredClone(this.jobs);
  }

  restore(snapshot: any[]) {
    this.jobs = snapshot;
  }

  async schedule(job: any) {
    this.jobs.push(job);
  }
}

export function createWorld() {
  const ordersRepository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();
  const gateway = new FakeGateway();
  const scheduler = new FakeScheduler();
  let now = FIXED_NOW;
  const clock = { now: () => now };
  let nextId = 0;
  const idSource = {
    next: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
  };
  return {
    ordersRepository,
    paymentsRepository,
    conversations,
    customers,
    gateway,
    scheduler,
    clock,
    idSource,
    updateId: 0,
    setNow: (value: Date) => {
      now = value;
    },
  };
}

export function createRuntime(world: ReturnType<typeof createWorld>) {
  const orders = createOrders({
    repository: world.ordersRepository,
    pricing: createPricing(),
    clock: world.clock,
    idSource: world.idSource,
  });
  const payments = createPayments({
    repository: world.paymentsRepository,
    clock: world.clock,
  });

  const scope = {
    customers: world.customers,
    conversations: world.conversations,
    orders,
    payments,
    deliverables: {},
    revisions: {},
    managerAuth: {},
    scheduler: world.scheduler,
  };

  const uow = {
    async run<T>(work: (s: typeof scope) => Promise<T>): Promise<T> {
      const ordersSnapshot = world.ordersRepository.snapshot();
      const paymentsSnapshot = world.paymentsRepository.snapshot();
      const conversationsSnapshot = world.conversations.snapshot();
      const schedulerSnapshot = world.scheduler.snapshot();
      try {
        return await work(scope);
      } catch (error) {
        world.ordersRepository.restore(ordersSnapshot);
        world.paymentsRepository.restore(paymentsSnapshot);
        world.conversations.restore(conversationsSnapshot);
        world.scheduler.restore(schedulerSnapshot);
        throw error;
      }
    },
  };

  const operations = createOperations({
    uow,
    gateway: world.gateway,
    clock: world.clock,
    idSource: world.idSource,
  });

  return { orders, payments, operations };
}

export function makeOrder(overrides: Record<string, any> = {}) {
  return {
    id: "seed-order-1",
    customerPhone: CUSTOMER_PHONE,
    service: "proposal_writing",
    state: "delivered",
    declarationAcceptedAt: new Date("2026-02-01T00:00:00.000Z"),
    university: "دانشگاه تهران",
    degree: "professional_doctorate",
    major: "medicine",
    title: "عنوان پیشنهادی",
    rush: false,
    totalStars: 800,
    depositStars: 400,
    finalPaymentStars: 400,
    acceptedAt: new Date("2026-02-02T00:00:00.000Z"),
    deadlineAt: new Date("2026-02-09T00:00:00.000Z"),
    readyAt: new Date("2026-02-05T00:00:00.000Z"),
    deadlineMissedAt: null,
    cancelledAt: null,
    createdAt: new Date("2026-02-01T00:00:00.000Z"),
    updatedAt: new Date("2026-02-01T00:00:00.000Z"),
    ...overrides,
  };
}

export function sendText(
  world: ReturnType<typeof createWorld>,
  runtime: ReturnType<typeof createRuntime>,
  text: string,
) {
  world.updateId += 1;
  return runtime.operations.handleUpdate({
    updateId: world.updateId,
    kind: "message",
    chatId: CHAT,
    userId: USER_ID,
    text,
  });
}

export function sendCallback(
  world: ReturnType<typeof createWorld>,
  runtime: ReturnType<typeof createRuntime>,
  data: string,
) {
  world.updateId += 1;
  return runtime.operations.handleUpdate({
    updateId: world.updateId,
    kind: "callback_query",
    chatId: CHAT,
    userId: USER_ID,
    data,
  });
}

export function messagesSince(world: ReturnType<typeof createWorld>, mark: number) {
  return world.gateway.messages.slice(mark);
}

export function messagesText(messages: any[]) {
  return messages.map((message) => message.text ?? "").join("\n");
}

export function combinedTextSince(world: ReturnType<typeof createWorld>, mark: number) {
  return messagesText(messagesSince(world, mark));
}

export function combinedSurface(messages: any[]) {
  return messages
    .map(
      (message) =>
        `${message.text ?? ""}\n${message.replyMarkup ? JSON.stringify(message.replyMarkup) : ""}`,
    )
    .join("\n");
}

function isButton(node: any) {
  return (
    node &&
    typeof node === "object" &&
    typeof node.text === "string" &&
    (typeof node.callback_data === "string" ||
      typeof node.callbackData === "string" ||
      typeof node.data === "string")
  );
}

function walkButtons(value: any, visit: (button: any) => void) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) walkButtons(item, visit);
    return;
  }
  if (isButton(value)) visit(value);
  for (const child of Object.values(value)) walkButtons(child, visit);
}

export function collectButtons(messages: any[]) {
  const buttons: any[] = [];
  for (const message of messages) {
    walkButtons(message.replyMarkup, (button) => buttons.push(button));
  }
  return buttons;
}

export function buttonLabels(messages: any[]) {
  return collectButtons(messages).map((button) => button.text);
}

function callbackDataOf(button: any): string {
  return button.callback_data ?? button.callbackData ?? button.data;
}

export function findButtonData(messages: any[], label: string): string {
  const button = collectButtons(messages).find((candidate) => candidate.text === label);
  if (!button) {
    throw new Error(
      `button "${label}" not found in reply markup; labels=${JSON.stringify(buttonLabels(messages))}`,
    );
  }
  return callbackDataOf(button);
}

export function hasButtonLabel(messages: any[], label: string) {
  return collectButtons(messages).some((candidate) => candidate.text === label);
}

export function findButtonDataContaining(messages: any[], substring: string): string {
  const button = collectButtons(messages).find((candidate) => {
    const data = callbackDataOf(candidate);
    return typeof data === "string" && data.includes(substring);
  });
  if (!button) {
    throw new Error(
      `no button callback data contains "${substring}"; labels=${JSON.stringify(buttonLabels(messages))}`,
    );
  }
  return callbackDataOf(button);
}

export function findDetailAndAction(
  world: ReturnType<typeof createWorld>,
  runtime: ReturnType<typeof createRuntime>,
  orderId: string,
  actionLabel: string,
): Promise<string> {
  return (async () => {
    const listMark = world.gateway.messages.length;
    await sendText(world, runtime, "سفارش‌های من");
    const listMessages = messagesSince(world, listMark);
    const detailData = findButtonDataContaining(listMessages, orderId);
    const detailMark = world.gateway.messages.length;
    await sendCallback(world, runtime, detailData);
    const detailMessages = messagesSince(world, detailMark);
    return findButtonData(detailMessages, actionLabel);
  })();
}
