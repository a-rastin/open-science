import { describe, expect, it } from "vitest";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createOperations } from "../../src/app/operations/index";

const FIXED_NOW = new Date("2026-05-05T08:00:00.000Z");
const LATER_NOW = new Date("2026-05-05T08:30:00.000Z");
const CUSTOMER_PHONE = "+989121234567";
const CHAT = "chat-1";
const USER_ID = "telegram-user-1";

const ACTIVE_STATES = ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"];
const ALL_STATES = [...ACTIVE_STATES, "delivered", "in_revision", "cancelled"];
const NON_DRAFT_STATES = ALL_STATES.filter((state) => state !== "draft");

class FakeOrdersRepository {
  rows = new Map<string, any>();
  failNextUpdate = false;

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
    if (row.state !== "draft") {
      for (const field of ["university", "degree", "major", "title"]) {
        if (row[field] === null || row[field] === undefined || row[field] === "") {
          throw new Error(`non-Draft order requires ${field}`);
        }
      }
      if (typeof row.rush !== "boolean") {
        throw new Error("non-Draft order requires rush");
      }
      for (const field of ["totalStars", "depositStars", "finalPaymentStars"]) {
        if (!Number.isInteger(row[field]) || row[field] <= 0) {
          throw new Error("non-Draft order requires complete frozen quote");
        }
      }
      if (row.totalStars !== row.depositStars + row.finalPaymentStars) {
        throw new Error("quote total must equal deposit plus final payment");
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
    if (this.failNextUpdate) {
      this.failNextUpdate = false;
      throw new Error("simulated Order update failure");
    }
    this.validate(row);
    if (!this.rows.has(row.id)) throw new Error("order not found");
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

  private assertAppliedUniqueness(payment: any) {
    if (
      payment.appliedAt !== null &&
      payment.refundedAt === null &&
      (payment.purpose === "deposit" || payment.purpose === "final_payment")
    ) {
      for (const existing of this.payments.values()) {
        if (
          existing.id !== payment.id &&
          existing.orderId === payment.orderId &&
          existing.purpose === payment.purpose &&
          existing.appliedAt !== null &&
          existing.refundedAt === null
        ) {
          throw new Error("applied unrefunded Payments are unique per Order and purpose");
        }
      }
    }
  }

  async insertPayment(payment: any) {
    if (!Number.isInteger(payment.amountStars) || payment.amountStars <= 0) {
      throw new Error("Payment amount must be a positive whole number of Stars");
    }
    for (const existing of this.payments.values()) {
      if (existing.telegramPaymentChargeId === payment.telegramPaymentChargeId) {
        throw new Error("telegramPaymentChargeId must be unique");
      }
    }
    this.assertAppliedUniqueness(payment);
    this.payments.set(payment.id, structuredClone(payment));
  }

  async updatePayment(payment: any) {
    if (!this.payments.has(payment.id)) throw new Error("Payment not found");
    if (!Number.isInteger(payment.amountStars) || payment.amountStars <= 0) {
      throw new Error("Payment amount must be a positive whole number of Stars");
    }
    for (const existing of this.payments.values()) {
      if (
        existing.id !== payment.id &&
        existing.telegramPaymentChargeId === payment.telegramPaymentChargeId
      ) {
        throw new Error("telegramPaymentChargeId must be unique");
      }
    }
    this.assertAppliedUniqueness(payment);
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
    telegramPaymentChargeId = `charge-${id}`,
    providerPaymentChargeId = `provider-${id}`,
    telegramUserId = USER_ID,
    paidAt = FIXED_NOW,
    appliedAt = FIXED_NOW,
    refundedAt = null,
  }: any) {
    this.payments.set(id, {
      id,
      orderId,
      revisionRequestId: null,
      purpose,
      amountStars,
      telegramPaymentChargeId,
      providerPaymentChargeId,
      telegramUserId,
      paidAt,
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

  get link() {
    return `https://t.me/$invoice-${this.invoiceLinks.length}`;
  }

  async sendMessage(input: any) {
    this.messages.push(structuredClone(input));
    return { messageId: this.messages.length };
  }

  async createInvoiceLink(input: any) {
    this.invoiceLinks.push(structuredClone(input));
    return `https://t.me/$invoice-${this.invoiceLinks.length}`;
  }

  async answerPreCheckoutQuery(_input: any) {}

  async answerCallbackQuery(_input: any) {}
}

class FakeScheduler {
  jobs: any[] = [];
  failNextSchedule = false;

  snapshot() {
    return structuredClone(this.jobs);
  }

  restore(snapshot: any[]) {
    this.jobs = snapshot;
  }

  async schedule(job: any) {
    this.jobs.push(structuredClone(job));
    if (this.failNextSchedule) {
      this.failNextSchedule = false;
      throw new Error("simulated job enqueue failure");
    }
  }
}

class FakeLogger {
  records: Array<{ level: string; args: unknown[] }> = [];

  private log(level: string, args: unknown[]) {
    this.records.push({ level, args });
  }

  debug(...args: unknown[]) {
    this.log("debug", args);
  }

  info(...args: unknown[]) {
    this.log("info", args);
  }

  warn(...args: unknown[]) {
    this.log("warn", args);
  }

  error(...args: unknown[]) {
    this.log("error", args);
  }
}

function createWorld() {
  const ordersRepository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();
  const gateway = new FakeGateway();
  const scheduler = new FakeScheduler();
  const logger = new FakeLogger();
  let now = FIXED_NOW;
  const clock = {
    now: () => now,
    setNow: (value: Date) => {
      now = value;
    },
  };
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
    logger,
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
    logger: world.logger,
  } as any);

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

function successfulPaymentUpdate(
  world: ReturnType<typeof createWorld>,
  overrides: Record<string, any> = {},
) {
  world.updateId += 1;
  return {
    updateId: world.updateId,
    kind: "successful_payment",
    chatId: CHAT,
    userId: USER_ID,
    currency: "XTR",
    totalAmount: 475,
    invoicePayload: "os:invoice:missing",
    telegramPaymentChargeId: `charge-${world.updateId}`,
    providerPaymentChargeId: `provider-${world.updateId}`,
    ...overrides,
  };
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

function hasAnomalyLog(world: ReturnType<typeof createWorld>) {
  return world.logger.records.some(
    (record) => record.level === "warn" || record.level === "error",
  );
}

function expectConfirmationJob(world: ReturnType<typeof createWorld>) {
  expect(world.scheduler.jobs).toHaveLength(1);
  const job = world.scheduler.jobs[0];
  expect(job.kind).toBe("telegram.send_message");
  expect(typeof job.dedupeKey).toBe("string");
  expect(job.dedupeKey.length).toBeGreaterThan(0);
  expect(job.runAt).toBeInstanceOf(Date);
  expect(job.payload).toMatchObject({ chatId: CHAT });
  expect(job.payload.text).toMatch(/[\u0600-\u06FF]/);
}

describe("spec-02-ticket-03 successful payment settlement", () => {
  it("records an applied Deposit Payment, moves the complete Draft to Awaiting Acceptance, and enqueues the Customer confirmation", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { order, invoice } = await seedPayableDeposit(world, runtime);

    await runtime.operations.handleUpdate(
      successfulPaymentUpdate(world, {
        invoicePayload: invoice.payload,
        totalAmount: 475,
        currency: "XTR",
        telegramPaymentChargeId: "charge-happy",
        providerPaymentChargeId: "provider-happy",
      }),
    );

    const settled = await runtime.orders.get(order.id);
    expect(settled?.state).toBe("awaiting_acceptance");
    expect(settled?.totalStars).toBe(950);
    expect(settled?.depositStars).toBe(475);
    expect(settled?.finalPaymentStars).toBe(475);

    const payments = await runtime.payments.listForOrder(order.id);
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 475,
      telegramPaymentChargeId: "charge-happy",
      providerPaymentChargeId: "provider-happy",
      telegramUserId: USER_ID,
      paidAt: FIXED_NOW,
      appliedAt: FIXED_NOW,
      refundedAt: null,
    });
    expect(await runtime.payments.findApplied({ orderId: order.id, purpose: "deposit" })).toEqual(
      payments[0],
    );
    expectConfirmationJob(world);
  });

  it("deduplicates repeated successful payment observations by Telegram charge id and changes nothing", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { order, invoice } = await seedPayableDeposit(world, runtime);
    const update = successfulPaymentUpdate(world, {
      invoicePayload: invoice.payload,
      totalAmount: 475,
      currency: "XTR",
      telegramPaymentChargeId: "charge-idempotent",
      providerPaymentChargeId: "provider-idempotent",
    });

    await runtime.operations.handleUpdate(update);

    const orderAfterFirst = await runtime.orders.get(order.id);
    const paymentsAfterFirst = await runtime.payments.listForOrder(order.id);
    const jobsAfterFirst = structuredClone(world.scheduler.jobs);
    expect(paymentsAfterFirst).toHaveLength(1);
    expect(jobsAfterFirst).toHaveLength(1);

    world.clock.setNow(LATER_NOW);
    await runtime.operations.handleUpdate({ ...update, updateId: update.updateId + 1 });

    expect(await runtime.orders.get(order.id)).toEqual(orderAfterFirst);
    expect(await runtime.payments.listForOrder(order.id)).toEqual(paymentsAfterFirst);
    expect(world.scheduler.jobs).toEqual(jobsAfterFirst);
    expect(hasAnomalyLog(world)).toBe(false);
  });

  it("rolls back the Payment, Order transition, and job when enqueuing the confirmation fails, then succeeds on redelivery", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { order, invoice } = await seedPayableDeposit(world, runtime);
    world.scheduler.failNextSchedule = true;

    await expect(
      runtime.operations.handleUpdate(
        successfulPaymentUpdate(world, {
          invoicePayload: invoice.payload,
          totalAmount: 475,
          currency: "XTR",
          telegramPaymentChargeId: "charge-retry",
          providerPaymentChargeId: "provider-retry",
        }),
      ),
    ).rejects.toThrow();

    expect((await runtime.orders.get(order.id))?.state).toBe("draft");
    expect(await runtime.payments.listForOrder(order.id)).toEqual([]);
    expect(await runtime.payments.findApplied({ orderId: order.id, purpose: "deposit" })).toBeNull();
    expect(world.scheduler.jobs).toEqual([]);

    await runtime.operations.handleUpdate(
      successfulPaymentUpdate(world, {
        invoicePayload: invoice.payload,
        totalAmount: 475,
        currency: "XTR",
        telegramPaymentChargeId: "charge-retry",
        providerPaymentChargeId: "provider-retry",
      }),
    );

    expect((await runtime.orders.get(order.id))?.state).toBe("awaiting_acceptance");
    expect(await runtime.payments.listForOrder(order.id)).toHaveLength(1);
    expect(await runtime.payments.findApplied({ orderId: order.id, purpose: "deposit" })).not.toBeNull();
    expectConfirmationJob(world);
  });

  it("rolls back the recorded Payment when advancing the Order fails", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { order, invoice } = await seedPayableDeposit(world, runtime);
    world.ordersRepository.failNextUpdate = true;

    await expect(
      runtime.operations.handleUpdate(
        successfulPaymentUpdate(world, {
          invoicePayload: invoice.payload,
          totalAmount: 475,
          currency: "XTR",
          telegramPaymentChargeId: "charge-order-fail",
          providerPaymentChargeId: "provider-order-fail",
        }),
      ),
    ).rejects.toThrow();

    expect((await runtime.orders.get(order.id))?.state).toBe("draft");
    expect(await runtime.payments.listForOrder(order.id)).toEqual([]);
    expect(await runtime.payments.findApplied({ orderId: order.id, purpose: "deposit" })).toBeNull();
    expect(world.scheduler.jobs).toEqual([]);
  });

  const anomalyCases = [
    {
      name: "an amount that does not match the invoice",
      overrides: { totalAmount: 476 },
      expectedAmount: 476,
    },
    {
      name: "a currency other than XTR",
      overrides: { currency: "USD" },
      expectedAmount: 475,
    },
  ];

  for (const anomalyCase of anomalyCases) {
    it(`records a successful payment unattached and logs an anomaly for ${anomalyCase.name}`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const runtime = createRuntime(world);
      const { order, invoice } = await seedPayableDeposit(world, runtime);
      const orderBefore = await runtime.orders.get(order.id);

      await runtime.operations.handleUpdate(
        successfulPaymentUpdate(world, {
          invoicePayload: invoice.payload,
          currency: "XTR",
          totalAmount: 475,
          telegramPaymentChargeId: `charge-${anomalyCase.expectedAmount}`,
          providerPaymentChargeId: "provider-anomaly",
          ...anomalyCase.overrides,
        }),
      );

      expect(await runtime.orders.get(order.id)).toEqual(orderBefore);
      const payments = await runtime.payments.listForOrder(order.id);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        orderId: order.id,
        purpose: "deposit",
        amountStars: anomalyCase.expectedAmount,
        telegramUserId: USER_ID,
        paidAt: FIXED_NOW,
        appliedAt: null,
        refundedAt: null,
      });
      expect(await runtime.payments.findApplied({ orderId: order.id, purpose: "deposit" })).toBeNull();
      expect(world.scheduler.jobs).toEqual([]);
      expect(hasAnomalyLog(world)).toBe(true);
    });
  }

  for (const invoicePayload of ["os:invoice:missing", "not-an-invoice"]) {
    it(`logs and ignores a successful payment whose payload matches no invoice: ${invoicePayload}`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const runtime = createRuntime(world);
      const { order } = await seedPayableDeposit(world, runtime);
      const orderBefore = await runtime.orders.get(order.id);

      await runtime.operations.handleUpdate(
        successfulPaymentUpdate(world, {
          invoicePayload,
          totalAmount: 475,
          currency: "XTR",
          telegramPaymentChargeId: "charge-unknown",
          providerPaymentChargeId: "provider-unknown",
        }),
      );

      expect(await runtime.orders.get(order.id)).toEqual(orderBefore);
      expect(await runtime.payments.listForOrder(order.id)).toEqual([]);
      expect(world.paymentsRepository.payments.size).toBe(0);
      expect(world.scheduler.jobs).toEqual([]);
      expect(hasAnomalyLog(world)).toBe(true);
    });
  }

  for (const state of NON_DRAFT_STATES) {
    it(`records a successful payment unattached with no lifecycle effect when the Order is ${state}`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const runtime = createRuntime(world);
      const seeded = makeOrder({ id: `order-${state}`, state });
      world.ordersRepository.seed(seeded);
      world.paymentsRepository.seedInvoice({
        id: `invoice-${state}`,
        orderId: seeded.id,
        amountStars: 400,
        payload: `os:invoice:invoice-${state}`,
      });

      await runtime.operations.handleUpdate(
        successfulPaymentUpdate(world, {
          invoicePayload: `os:invoice:invoice-${state}`,
          totalAmount: 400,
          currency: "XTR",
          telegramPaymentChargeId: `charge-state-${state}`,
          providerPaymentChargeId: `provider-state-${state}`,
        }),
      );

      expect(await runtime.orders.get(seeded.id)).toEqual(seeded);
      const payments = await runtime.payments.listForOrder(seeded.id);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        orderId: seeded.id,
        purpose: "deposit",
        amountStars: 400,
        telegramPaymentChargeId: `charge-state-${state}`,
        appliedAt: null,
        refundedAt: null,
      });
      expect(await runtime.payments.findApplied({ orderId: seeded.id, purpose: "deposit" })).toBeNull();
      expect(world.scheduler.jobs).toEqual([]);
      expect(hasAnomalyLog(world)).toBe(true);
    });
  }

  it("records a successful payment unattached when the Order is an incomplete Draft", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const draft = await runtime.orders.createDraft(CUSTOMER_PHONE);
    await runtime.orders.updateDraft(draft.id, { university: "دانشگاه تهران" });
    const draftBefore = await runtime.orders.get(draft.id);
    world.paymentsRepository.seedInvoice({
      id: "invoice-incomplete",
      orderId: draft.id,
      amountStars: 475,
      payload: "os:invoice:invoice-incomplete",
    });

    await runtime.operations.handleUpdate(
      successfulPaymentUpdate(world, {
        invoicePayload: "os:invoice:invoice-incomplete",
        totalAmount: 475,
        currency: "XTR",
        telegramPaymentChargeId: "charge-incomplete",
        providerPaymentChargeId: "provider-incomplete",
      }),
    );

    expect(await runtime.orders.get(draft.id)).toEqual(draftBefore);
    const payments = await runtime.payments.listForOrder(draft.id);
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ appliedAt: null, amountStars: 475 });
    expect(await runtime.payments.findApplied({ orderId: draft.id, purpose: "deposit" })).toBeNull();
    expect(world.scheduler.jobs).toEqual([]);
    expect(hasAnomalyLog(world)).toBe(true);
  });

  it("records a successful payment unattached when the Draft already has an applied unrefunded Deposit", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { order, invoice } = await seedPayableDeposit(world, runtime);
    const orderBefore = await runtime.orders.get(order.id);
    world.paymentsRepository.seedPayment({
      id: "payment-existing",
      orderId: order.id,
      amountStars: 475,
      appliedAt: FIXED_NOW,
      refundedAt: null,
    });

    await runtime.operations.handleUpdate(
      successfulPaymentUpdate(world, {
        invoicePayload: invoice.payload,
        totalAmount: 475,
        currency: "XTR",
        telegramPaymentChargeId: "charge-late",
        providerPaymentChargeId: "provider-late",
      }),
    );

    expect(await runtime.orders.get(order.id)).toEqual(orderBefore);
    const payments = await runtime.payments.listForOrder(order.id);
    expect(payments).toHaveLength(2);
    const late = payments.find((payment) => payment.telegramPaymentChargeId === "charge-late");
    expect(late).toMatchObject({ appliedAt: null, refundedAt: null, amountStars: 475 });
    expect(await runtime.payments.findApplied({ orderId: order.id, purpose: "deposit" })).toMatchObject({
      id: "payment-existing",
    });
    expect(world.scheduler.jobs).toEqual([]);
    expect(hasAnomalyLog(world)).toBe(true);
  });

  it("accepts settlement when the earlier applied Deposit was refunded", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    const { order, invoice } = await seedPayableDeposit(world, runtime);
    world.paymentsRepository.seedPayment({
      id: "payment-refunded",
      orderId: order.id,
      amountStars: 475,
      appliedAt: FIXED_NOW,
      refundedAt: FIXED_NOW,
    });

    await runtime.operations.handleUpdate(
      successfulPaymentUpdate(world, {
        invoicePayload: invoice.payload,
        totalAmount: 475,
        currency: "XTR",
        telegramPaymentChargeId: "charge-refunded-retry",
        providerPaymentChargeId: "provider-refunded-retry",
      }),
    );

    expect((await runtime.orders.get(order.id))?.state).toBe("awaiting_acceptance");
    const applied = await runtime.payments.findApplied({ orderId: order.id, purpose: "deposit" });
    expect(applied).toMatchObject({
      telegramPaymentChargeId: "charge-refunded-retry",
      appliedAt: FIXED_NOW,
      refundedAt: null,
    });
    expect(await runtime.payments.listForOrder(order.id)).toHaveLength(2);
    expectConfirmationJob(world);
  });
});
