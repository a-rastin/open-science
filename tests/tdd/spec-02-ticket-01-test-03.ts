import { describe, expect, it } from "vitest";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createOperations } from "../../src/app/operations/index";

const FIXED_NOW = new Date("2026-04-01T08:00:00.000Z");
const CUSTOMER_PHONE = "+989121234567";

class FakeOrdersRepository {
  rows = new Map<string, any>();

  snapshot() {
    return new Map([...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]));
  }

  restore(snapshot: Map<string, any>) {
    this.rows = snapshot;
  }

  async insert(row: any) {
    for (const existing of this.rows.values()) {
      if (
        existing.customerPhone === row.customerPhone &&
        ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"].includes(existing.state) &&
        ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"].includes(row.state)
      ) {
        const error = new Error("سفارش فعال دیگری برای این مشتری وجود دارد.");
        (error as any).code = "ORDER_ACTIVE_EXISTS";
        throw error;
      }
    }
    this.rows.set(row.id, structuredClone(row));
  }

  async update(row: any) {
    this.rows.set(row.id, structuredClone(row));
  }

  async getById(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async findActiveByCustomer(customerPhone: string) {
    for (const row of this.rows.values()) {
      if (
        row.customerPhone === customerPhone &&
        ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"].includes(row.state)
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
  bindings = new Map<string, string>();

  bind(chatId: string, phone: string) {
    this.bindings.set(chatId, phone);
  }

  async resolveByChat(chatId: string) {
    const phone = this.bindings.get(chatId);
    return phone ? { phone, phoneE164: phone } : null;
  }

  async requireByChat(chatId: string) {
    const phone = this.bindings.get(chatId);
    if (!phone) {
      const error = new Error("برای استفاده از فروشگاه ابتدا شمارهٔ موبایل خود را تأیید کنید.");
      (error as any).code = "CUSTOMER_UNVERIFIED";
      throw error;
    }
    return { phone, phoneE164: phone };
  }

  async resolveByTelegramUser(_telegramUserId: string) {
    return null;
  }
}

class FakePaymentsRepository {
  invoices = new Map<string, any>();

  async insertInvoice(invoice: any) {
    this.invoices.set(invoice.id, structuredClone(invoice));
  }

  async getInvoiceForTarget(target: any) {
    for (const invoice of this.invoices.values()) {
      if (invoice.purpose === target.purpose && invoice.orderId === target.orderId) {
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

  async findApplied() {
    return null;
  }
}

class FakeGateway {
  messages: Array<{ kind: "send" | "edit"; chatId: string; text: string; replyMarkup?: any }> = [];
  callbackAnswers: any[] = [];
  invoiceLinks: any[] = [];

  async sendMessage(input: any) {
    this.messages.push({
      kind: "send",
      chatId: input.chatId,
      text: input.text,
      replyMarkup: input.replyMarkup,
    });
    return { messageId: this.messages.length };
  }

  async editMessageText(input: any) {
    this.messages.push({
      kind: "edit",
      chatId: input.chatId,
      text: input.text,
      replyMarkup: input.replyMarkup,
    });
  }

  async answerCallbackQuery(input: any) {
    this.callbackAnswers.push(input);
  }

  async sendDocument(_input: any) {
    throw new Error("not used in spec-02-ticket-01 red test");
  }

  async createInvoiceLink(input: any) {
    this.invoiceLinks.push(structuredClone(input));
    return `https://t.me/$invoice-${this.invoiceLinks.length}`;
  }

  async answerPreCheckoutQuery(_input: any) {
    throw new Error("not used in spec-02-ticket-01 red test");
  }

  async refundStarPayment(_input: any) {
    throw new Error("not used in spec-02-ticket-01 red test");
  }

  async getMe() {
    return { username: "open_science_test_bot" };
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
  const repository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();
  const gateway = new FakeGateway();
  const scheduler = new FakeScheduler();
  const clock = { now: () => FIXED_NOW };
  let nextId = 0;
  const idSource = { next: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}` };
  return { repository, paymentsRepository, conversations, customers, gateway, scheduler, clock, idSource, updateId: 0 };
}

function createRuntime(world: ReturnType<typeof createWorld>) {
  const pricing = createPricing();
  const orders = createOrders({
    repository: world.repository,
    pricing,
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
      const repositorySnapshot = world.repository.snapshot();
      const conversationSnapshot = world.conversations.snapshot();
      const schedulerSnapshot = world.scheduler.snapshot();
      try {
        return await work(scope);
      } catch (error) {
        world.repository.restore(repositorySnapshot);
        world.conversations.restore(conversationSnapshot);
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

  return { orders, operations };
}

function sendText(
  runtime: ReturnType<typeof createRuntime>,
  world: ReturnType<typeof createWorld>,
  text: string,
) {
  world.updateId += 1;
  return runtime.operations.handleUpdate({
    updateId: world.updateId,
    kind: "message",
    chatId: "chat-1",
    userId: "telegram-user-1",
    text,
  });
}

function sendCallback(
  runtime: ReturnType<typeof createRuntime>,
  world: ReturnType<typeof createWorld>,
  data: string,
) {
  world.updateId += 1;
  return runtime.operations.handleUpdate({
    updateId: world.updateId,
    kind: "callback_query",
    id: `cb-${world.updateId}`,
    chatId: "chat-1",
    userId: "telegram-user-1",
    data,
  });
}

function messagesSince(world: ReturnType<typeof createWorld>, mark: number) {
  return world.gateway.messages.slice(mark);
}

function combinedTextSince(world: ReturnType<typeof createWorld>, mark: number) {
  return messagesSince(world, mark)
    .map((message) => message.text ?? "")
    .join("\n");
}

function isButton(node: any) {
  return (
    node &&
    typeof node === "object" &&
    typeof node.text === "string" &&
    (typeof node.callback_data === "string" || typeof node.callbackData === "string" || typeof node.data === "string")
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

function buttonLabels(messages: Array<{ replyMarkup?: any }>) {
  const labels: string[] = [];
  for (const message of messages) {
    walkButtons(message.replyMarkup, (button) => labels.push(button.text));
  }
  return labels;
}

function findButtonData(
  label: string,
  messages: Array<{ replyMarkup?: any }>,
): string {
  let found: string | null = null;
  for (const message of messages) {
    walkButtons(message.replyMarkup, (button) => {
      if (button.text === label) {
        found = button.callback_data ?? button.callbackData ?? button.data;
      }
    });
  }
  if (!found) {
    throw new Error(`button "${label}" not found in reply markup; labels=${JSON.stringify(buttonLabels(messages))}`);
  }
  return found;
}

describe("spec-02-ticket-01 shop-to-quote bot walkthrough", () => {
  it("walks a verified Customer through shop, declaration, all intake fields, a simulated restart, and Persian-digit quote", async () => {
    const world = createWorld();
    world.customers.bind("chat-1", CUSTOMER_PHONE);
    let runtime = createRuntime(world);

    let mark = world.gateway.messages.length;
    await sendText(runtime, world, "فروشگاه");
    const shopText = combinedTextSince(world, mark);
    expect(shopText).toContain("نگارش پروپوزال");
    expect(shopText).toContain("متن را خوانده و مفاد آن را می‌پذیرم");
    const declAcceptData = findButtonData("متن را خوانده و مفاد آن را می‌پذیرم", messagesSince(world, mark));
    expect(declAcceptData).toBe("decl:accept");
    expect(await world.repository.listByCustomer(CUSTOMER_PHONE)).toHaveLength(0);

    mark = world.gateway.messages.length;
    await sendCallback(runtime, world, declAcceptData);
    const ordersAfterAccept = await world.repository.listByCustomer(CUSTOMER_PHONE);
    expect(ordersAfterAccept).toHaveLength(1);
    const draft = ordersAfterAccept[0];
    expect(draft.service).toBe("proposal_writing");
    expect(draft.state).toBe("draft");
    expect(new Date(draft.declarationAcceptedAt).toISOString()).toBe(FIXED_NOW.toISOString());
    const conversation = await world.conversations.get("chat-1");
    expect(conversation?.draftOrderId ?? conversation?.draft_order_id).toBe(draft.id);
    expect(combinedTextSince(world, mark)).toContain("نام دانشگاه محل تحصیل خود را بنویسید.");

    mark = world.gateway.messages.length;
    await sendText(runtime, world, "دانشگاه تهران");
    expect((await runtime.orders.get(draft.id))?.university).toBe("دانشگاه تهران");
    expect(combinedTextSince(world, mark)).toContain("لطفا مقطع تحصیلی خود را انتخاب کنید.");
    const degreeMessages = messagesSince(world, mark);
    const professionalData = findButtonData("دکتری حرفه‌ای", degreeMessages);
    findButtonData("دکتری تخصصی بالینی", degreeMessages);

    runtime = createRuntime(world);

    mark = world.gateway.messages.length;
    await sendCallback(runtime, world, professionalData);
    expect((await runtime.orders.get(draft.id))?.degree).toBe("professional_doctorate");
    expect((await runtime.orders.get(draft.id))?.university).toBe("دانشگاه تهران");
    const majorMessages = messagesSince(world, mark);
    const majorLabels = buttonLabels(majorMessages);
    expect(majorLabels).toEqual(expect.arrayContaining(["پزشکی", "دندان پزشکی", "داروسازی"]));
    expect(majorLabels).not.toContain("بیماری‌های داخلی");
    expect(majorLabels).not.toContain("جراحی عمومی");
    const medicineData = findButtonData("پزشکی", majorMessages);

    mark = world.gateway.messages.length;
    await sendCallback(runtime, world, "major:internal_medicine");
    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect((await runtime.orders.get(draft.id))?.major).toBeNull();

    mark = world.gateway.messages.length;
    await sendCallback(runtime, world, medicineData);
    expect((await runtime.orders.get(draft.id))?.major).toBe("medicine");
    expect(combinedTextSince(world, mark)).toContain("عنوان پروپوزال خود را بنویسید.");

    mark = world.gateway.messages.length;
    await sendText(runtime, world, "بررسی نقش هوش مصنوعی در آموزش پزشکی");
    expect((await runtime.orders.get(draft.id))?.title).toBe("بررسی نقش هوش مصنوعی در آموزش پزشکی");
    const rushMessages = messagesSince(world, mark);
    const rushData = findButtonData("عجله دارم", rushMessages);
    findButtonData("عادی", rushMessages);

    mark = world.gateway.messages.length;
    await sendCallback(runtime, world, rushData);
    const quoted = await runtime.orders.get(draft.id);
    expect(quoted?.rush).toBe(true);
    expect(quoted?.totalStars).toBe(950);
    expect(quoted?.depositStars).toBe(475);
    expect(quoted?.finalPaymentStars).toBe(475);
    const quoteText = combinedTextSince(world, mark);
    expect(quoteText).toContain("۹۵۰");
    expect(quoteText).toContain("۴۷۵");
    expect((quoteText.match(/۴۷۵/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(quoteText).not.toContain("950");
    expect(quoteText).not.toContain("475");
  });

  it("rejects declaration acceptance from an unverified chat with CUSTOMER_UNVERIFIED and creates no Draft", async () => {
    const world = createWorld();
    const runtime = createRuntime(world);

    await expect(sendCallback(runtime, world, "decl:accept")).rejects.toMatchObject({
      code: "CUSTOMER_UNVERIFIED",
    });
    expect(await world.repository.listByCustomer(CUSTOMER_PHONE)).toHaveLength(0);
  });

  it("rejects starting another Order while an Active Order exists with a Persian reason and no second Draft", async () => {
    const world = createWorld();
    world.customers.bind("chat-1", CUSTOMER_PHONE);
    const runtime = createRuntime(world);
    await runtime.orders.createDraft(CUSTOMER_PHONE);

    const mark = world.gateway.messages.length;
    await sendCallback(runtime, world, "decl:accept");

    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect(await world.repository.listByCustomer(CUSTOMER_PHONE)).toHaveLength(1);
  });

  it("rejects an over-200-character University in the bot with Persian copy and keeps the prompt state", async () => {
    const world = createWorld();
    world.customers.bind("chat-1", CUSTOMER_PHONE);
    const runtime = createRuntime(world);
    await sendText(runtime, world, "فروشگاه");
    await sendCallback(runtime, world, "decl:accept");
    const draft = (await world.repository.listByCustomer(CUSTOMER_PHONE))[0];

    const mark = world.gateway.messages.length;
    await sendText(runtime, world, "x".repeat(201));

    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect((await runtime.orders.get(draft.id))?.university).toBeNull();
  });
});
