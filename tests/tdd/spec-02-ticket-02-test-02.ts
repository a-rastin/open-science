import { describe, expect, it } from "vitest";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createOperations } from "../../src/app/operations/index";

const FIXED_NOW = new Date("2026-05-02T09:00:00.000Z");
const CUSTOMER_PHONE = "+989121234567";
const OTHER_CUSTOMER_PHONE = "+989120000002";
const CHAT = "chat-1";
const OTHER_CHAT = "chat-2";
const USER_ID = "telegram-user-1";
const OTHER_USER_ID = "telegram-user-2";
const STRANGER_USER_ID = "telegram-user-unknown";

const ACTIVE_STATES = ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"];
const ALL_STATES = [...ACTIVE_STATES, "delivered", "in_revision", "cancelled"];

class FakeOrdersRepository {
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
    this.assertActiveSlot(row);
    this.rows.set(row.id, structuredClone(row));
  }

  async getById(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async listByCustomer(customerPhone: string) {
    return [...this.rows.values()]
      .filter((row) => row.customerPhone === customerPhone)
      .map((row) => structuredClone(row));
  }

  async findActiveByCustomer(customerPhone: string) {
    for (const row of this.rows.values()) {
      if (row.customerPhone === customerPhone && ACTIVE_STATES.includes(row.state)) {
        return structuredClone(row);
      }
    }
    return null;
  }

  seed(row: any) {
    this.validate(row);
    this.rows.set(row.id, structuredClone(row));
  }
}

class FakePaymentsRepository {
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

  seedInvoice({
    id,
    orderId,
    amountStars,
    payload,
    purpose = "deposit",
    link = `https://t.me/$seed-${id}`,
  }: any) {
    this.invoices.set(id, {
      id,
      orderId,
      revisionRequestId: null,
      purpose,
      amountStars,
      payload,
      telegramInvoiceLink: link,
      createdAt: FIXED_NOW,
    });
  }

  seedPayment({
    id,
    orderId,
    amountStars = 475,
    purpose = "deposit",
    appliedAt = FIXED_NOW,
    refundedAt = null,
    telegramUserId = USER_ID,
  }: any) {
    this.payments.set(id, {
      id,
      orderId,
      revisionRequestId: null,
      purpose,
      amountStars,
      telegramPaymentChargeId: `charge-${id}`,
      providerPaymentChargeId: `provider-${id}`,
      telegramUserId,
      paidAt: FIXED_NOW,
      appliedAt,
      refundedAt,
      createdAt: FIXED_NOW,
    });
  }
}

class FakeConversationStore {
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
}

class FakeCustomers {
  byChat = new Map<string, string>();
  byUser = new Map<string, string>();

  bind(chatId: string, phone: string, telegramUserId: string) {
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

class FakeGateway {
  messages: any[] = [];
  invoiceLinks: any[] = [];
  preCheckoutAnswers: any[] = [];
  failInvoiceLink = false;

  get link() {
    return `https://t.me/$invoice-${this.invoiceLinks.length}`;
  }

  async sendMessage(input: any) {
    this.messages.push(structuredClone(input));
    return { messageId: this.messages.length };
  }

  async createInvoiceLink(input: any) {
    if (this.failInvoiceLink) throw new Error("telegram unavailable");
    this.invoiceLinks.push(structuredClone(input));
    return `https://t.me/$invoice-${this.invoiceLinks.length}`;
  }

  async answerPreCheckoutQuery(input: any) {
    this.preCheckoutAnswers.push(structuredClone(input));
  }
}

class FakeScheduler {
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

function createWorld() {
  const ordersRepository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();
  const gateway = new FakeGateway();
  const scheduler = new FakeScheduler();
  const clock = { now: () => FIXED_NOW };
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
  };
}

function createRuntime(world: ReturnType<typeof createWorld>) {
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

function makeOrder(overrides: Record<string, any> = {}) {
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

function sendText(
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

function sendCallback(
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

function preCheckoutUpdate(
  world: ReturnType<typeof createWorld>,
  overrides: Record<string, any> = {},
) {
  world.updateId += 1;
  return {
    updateId: world.updateId,
    kind: "pre_checkout_query",
    chatId: CHAT,
    preCheckoutQueryId: `pcq-${world.updateId}`,
    userId: USER_ID,
    currency: "XTR",
    totalAmount: 475,
    invoicePayload: "os:invoice:missing",
    ...overrides,
  };
}

function messagesSince(world: ReturnType<typeof createWorld>, mark: number) {
  return world.gateway.messages.slice(mark);
}

function findRushButtonData(messages: any[], label: string): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const markup = messages[index]?.replyMarkup;
    if (!markup) continue;
    const rows = markup.inline_keyboard ?? [];
    for (const row of rows) {
      for (const button of row) {
        if (button?.text === label && typeof button.callback_data === "string") {
          return button.callback_data;
        }
      }
    }
  }
  throw new Error(`rush button "${label}" not found`);
}

function collectUrlButtons(messages: any[]) {
  const buttons: any[] = [];
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value.text === "string" && typeof value.url === "string") {
      buttons.push(value);
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(messages.map((message) => message.replyMarkup));
  return buttons;
}

async function seedCompleteDraft(
  world: ReturnType<typeof createWorld>,
  runtime: ReturnType<typeof createRuntime>,
) {
  const draft = await runtime.orders.createDraft(CUSTOMER_PHONE);
  return runtime.orders.updateDraft(draft.id, {
    university: "دانشگاه علوم پزشکی تهران",
    degree: "professional_doctorate",
    major: "medicine",
    title: "بررسی نقش هوش مصنوعی در آموزش پزشکی",
    rush: true,
  });
}

async function seedPayableDeposit(
  world: ReturnType<typeof createWorld>,
  runtime: ReturnType<typeof createRuntime>,
) {
  const order = await seedCompleteDraft(world, runtime);
  await world.conversations.save({ chatId: CHAT, step: "quote", draftOrderId: order.id });
  await runtime.operations.requestDepositPayment(CHAT);
  const invoice = [...world.paymentsRepository.invoices.values()][0];
  return { order, invoice };
}

async function expectPreCheckoutRejected(
  world: ReturnType<typeof createWorld>,
  runtime: ReturnType<typeof createRuntime>,
  update: any,
) {
  const ordersBefore = world.ordersRepository.snapshot();
  const paymentsBefore = world.paymentsRepository.snapshot();
  const messagesBefore = world.gateway.messages.length;
  const answersBefore = world.gateway.preCheckoutAnswers.length;

  await runtime.operations.handleUpdate(update);

  expect(world.gateway.preCheckoutAnswers).toHaveLength(answersBefore + 1);
  const answer = world.gateway.preCheckoutAnswers.at(-1);
  expect(answer).toMatchObject({ preCheckoutQueryId: update.preCheckoutQueryId, ok: false });
  expect(answer.errorMessage).toMatch(/[\u0600-\u06FF]/);
  expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
  expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
  expect(world.gateway.messages).toHaveLength(messagesBefore);
}

describe("spec-02-ticket-02 Deposit payment message", () => {
  it("creates one Deposit invoice from the Telegram Gateway and sends a payment message with its URL after the quote", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);

    await sendText(world, runtime, "فروشگاه");
    await sendCallback(world, runtime, "decl:accept");
    await sendText(world, runtime, "دانشگاه علوم پزشکی تهران");
    await sendCallback(world, runtime, "degree:professional_doctorate");
    await sendCallback(world, runtime, "major:medicine");
    await sendText(world, runtime, "بررسی نقش هوش مصنوعی در آموزش پزشکی");
    const mark = world.gateway.messages.length;
    await sendCallback(world, runtime, findRushButtonData(world.gateway.messages, "عجله دارم"));

    const order = (await runtime.orders.listForCustomer(CUSTOMER_PHONE))[0];
    expect(order.totalStars).toBe(950);
    expect(order.depositStars).toBe(475);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const linkRequest = world.gateway.invoiceLinks[0];
    expect(linkRequest.currency).toBe("XTR");
    expect(linkRequest.prices).toEqual([{ label: expect.any(String), amount: 475 }]);
    expect(linkRequest.payload).toMatch(/^os:invoice:.+$/);

    const invoices = [...world.paymentsRepository.invoices.values()];
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 475,
      payload: linkRequest.payload,
      telegramInvoiceLink: world.gateway.link,
    });
    expect(invoices[0].payload).toBe(`os:invoice:${invoices[0].id}`);

    const urlButtons = collectUrlButtons(messagesSince(world, mark));
    expect(urlButtons).toHaveLength(1);
    expect(urlButtons[0].url).toBe(world.gateway.link);
    expect(urlButtons[0].text).toMatch(/[\u0600-\u06FF]/);
  });

  it("reuses the stored Deposit invoice on a later request without calling createInvoiceLink again", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { invoice } = await seedPayableDeposit(world, runtime);
    const mark = world.gateway.messages.length;

    await runtime.operations.requestDepositPayment(CHAT);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect([...world.paymentsRepository.invoices.values()]).toHaveLength(1);
    const urlButtons = collectUrlButtons(messagesSince(world, mark));
    expect(urlButtons).toHaveLength(1);
    expect(urlButtons[0].url).toBe(invoice.telegramInvoiceLink);
  });

  it("rejects an incomplete Draft with ORDER_INCOMPLETE, a Persian reason, and no invoice", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const draft = await runtime.orders.createDraft(CUSTOMER_PHONE);
    await world.conversations.save({ chatId: CHAT, step: "quote", draftOrderId: draft.id });
    const mark = world.gateway.messages.length;

    await expect(runtime.operations.requestDepositPayment(CHAT)).rejects.toMatchObject({
      code: "ORDER_INCOMPLETE",
      message: expect.stringMatching(/[\u0600-\u06FF]/),
    });

    expect(world.gateway.invoiceLinks).toHaveLength(0);
    expect(world.paymentsRepository.invoices.size).toBe(0);
    expect(world.gateway.messages).toHaveLength(mark);
  });

  it("records no invoice when the Telegram Gateway fails to return a link", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const order = await seedCompleteDraft(world, runtime);
    await world.conversations.save({ chatId: CHAT, step: "quote", draftOrderId: order.id });
    world.gateway.failInvoiceLink = true;

    await expect(runtime.operations.requestDepositPayment(CHAT)).rejects.toThrow();

    expect(world.paymentsRepository.invoices.size).toBe(0);
  });
});

describe("spec-02-ticket-02 pre-checkout answer", () => {
  it("accepts pre-checkout for the invoice's Customer on a complete Draft with matching amount and XTR currency", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { invoice } = await seedPayableDeposit(world, runtime);
    const ordersBefore = world.ordersRepository.snapshot();
    const paymentsBefore = world.paymentsRepository.snapshot();
    const messagesBefore = world.gateway.messages.length;

    await runtime.operations.handleUpdate(
      preCheckoutUpdate(world, { invoicePayload: invoice.payload }),
    );

    expect(world.gateway.preCheckoutAnswers).toHaveLength(1);
    expect(world.gateway.preCheckoutAnswers[0]).toMatchObject({ ok: true });
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(world.gateway.messages).toHaveLength(messagesBefore);
  });

  const rejectionCases = [
    {
      name: "an unknown invoice payload",
      overrides: { invoicePayload: "os:invoice:00000000-0000-4000-8000-999999999999" },
    },
    { name: "a malformed invoice payload", overrides: { invoicePayload: "not-an-invoice" } },
    { name: "a Telegram user bound to no Customer", overrides: { userId: STRANGER_USER_ID } },
    {
      name: "a Telegram user bound to a different Customer",
      overrides: { userId: OTHER_USER_ID },
    },
    { name: "an amount that does not match the invoice", overrides: { totalAmount: 476 } },
    { name: "a currency other than XTR", overrides: { currency: "USD" } },
  ];

  for (const rejectionCase of rejectionCases) {
    it(`rejects pre-checkout for ${rejectionCase.name} with ok=false, a Persian reason, and no state change`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      world.customers.bind(OTHER_CHAT, OTHER_CUSTOMER_PHONE, OTHER_USER_ID);
      const runtime = createRuntime(world);
      const { invoice } = await seedPayableDeposit(world, runtime);

      await expectPreCheckoutRejected(
        world,
        runtime,
        preCheckoutUpdate(world, { invoicePayload: invoice.payload, ...rejectionCase.overrides }),
      );
    });
  }

  for (const state of ["awaiting_acceptance", "in_progress", "cancelled"]) {
    it(`rejects pre-checkout when the Order is ${state} instead of a complete Draft`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const runtime = createRuntime(world);
      world.ordersRepository.seed(
        makeOrder({ id: `order-${state}`, state, acceptedAt: FIXED_NOW }),
      );
      world.paymentsRepository.seedInvoice({
        id: `invoice-${state}`,
        orderId: `order-${state}`,
        amountStars: 400,
        payload: `os:invoice:invoice-${state}`,
      });

      await expectPreCheckoutRejected(
        world,
        runtime,
        preCheckoutUpdate(world, {
          invoicePayload: `os:invoice:invoice-${state}`,
          totalAmount: 400,
        }),
      );
    });
  }

  it("rejects pre-checkout for an incomplete Draft without a frozen quote", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const draft = await runtime.orders.createDraft(CUSTOMER_PHONE);
    world.paymentsRepository.seedInvoice({
      id: "invoice-incomplete",
      orderId: draft.id,
      amountStars: 400,
      payload: "os:invoice:invoice-incomplete",
    });

    await expectPreCheckoutRejected(
      world,
      runtime,
      preCheckoutUpdate(world, { invoicePayload: "os:invoice:invoice-incomplete", totalAmount: 400 }),
    );
  });

  it("rejects pre-checkout when an applied unrefunded Deposit already exists", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { order, invoice } = await seedPayableDeposit(world, runtime);
    world.paymentsRepository.seedPayment({ id: "payment-applied", orderId: order.id });

    await expectPreCheckoutRejected(
      world,
      runtime,
      preCheckoutUpdate(world, { invoicePayload: invoice.payload }),
    );
  });

  it("accepts pre-checkout when the earlier applied Deposit was refunded", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { order, invoice } = await seedPayableDeposit(world, runtime);
    world.paymentsRepository.seedPayment({
      id: "payment-refunded",
      orderId: order.id,
      refundedAt: FIXED_NOW,
    });
    const ordersBefore = world.ordersRepository.snapshot();
    const paymentsBefore = world.paymentsRepository.snapshot();

    await runtime.operations.handleUpdate(
      preCheckoutUpdate(world, { invoicePayload: invoice.payload }),
    );

    expect(world.gateway.preCheckoutAnswers).toHaveLength(1);
    expect(world.gateway.preCheckoutAnswers[0]).toMatchObject({ ok: true });
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
  });
});
