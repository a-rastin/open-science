import { createOperations } from "../../src/app/operations/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  FakeConversationStore,
  FakeCustomers,
  FakeIdSource,
  FakeInvoiceScheduler,
  FakeOrdersRepository,
  FakePaymentsRepository,
  FakePricingRepository,
  NOW,
  RecordingGateway,
  VERSION_ONE,
  createClock,
  uuid,
} from "./spec-08-ticket-04-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  NOW,
  uuid,
};

export const OFFER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const DEFAULT_INVOICE_LIMITS = { minStars: 1, maxStars: 10_000 };

export class Ticket05OrdersRepository extends FakeOrdersRepository {
  updateLog: Array<{ id: string; order: any }> = [];

  async update(row: any) {
    await super.update(row);
    this.updateLog.push({ id: row.id, order: structuredClone(row) });
  }

  async updateIfState(row: any, expectedState: string): Promise<boolean> {
    const existing = this.rows.get(row.id);
    if (!existing || existing.state !== expectedState) return false;
    await this.update(row);
    return true;
  }

  updatesFor(orderId: string) {
    return this.updateLog.filter((entry) => entry.id === orderId);
  }
}

export class Ticket05PricingRepository extends FakePricingRepository {
  async lockCurrentForUpdate() {
    return this.getCurrent();
  }

  async lockCurrentForShare() {
    return this.getCurrent();
  }

  async findByFormId(formId: string) {
    for (const row of this.versions.values()) {
      if (row.formId === formId) return structuredClone(row);
    }
    return null;
  }

  async listVersions() {
    return [...this.versions.values()].map((row) => structuredClone(row));
  }

  async commitPublication(version: any) {
    this.versions.set(version.version, structuredClone(version));
    this.currentVersion = version.version;
  }

  async transaction<T>(work: (repository: this) => Promise<T>): Promise<T> {
    return work(this);
  }
}

export interface Ticket05WorldOptions {
  initialNow?: Date;
  orders?: any[];
  concurrentTransactions?: boolean;
}

export function createTicket05World(options: Ticket05WorldOptions = {}) {
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const gateway = new RecordingGateway();
  const ordersRepository = new Ticket05OrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const pricingRepository = new Ticket05PricingRepository(true);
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

  const pricing = createPricing({
    repository: pricingRepository,
    clock,
    invoiceLimits: DEFAULT_INVOICE_LIMITS,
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
      if (options.concurrentTransactions) return work(scope);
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
    });
  }

  let updateCounter = 0;
  let formCounter = 9000;

  const world: any = {
    clock,
    idSource,
    gateway,
    ordersRepository,
    paymentsRepository,
    pricingRepository,
    pricing,
    scheduler,
    conversations,
    customers,
    deliverables,
    orders,
    payments,
    uow,
    operations: buildOperations(),
    publishPrices: async (overrides: Record<string, number> = {}) => {
      const current = await pricingRepository.getCurrent();
      const base = current ?? VERSION_ONE;
      formCounter += 1;
      return pricing.publish(
        { chatId: "900001" },
        uuid(formCounter),
        {
          professionalBase: overrides.professionalBase ?? base.professionalBase,
          clinicalBase: overrides.clinicalBase ?? base.clinicalBase,
          rushSurcharge: overrides.rushSurcharge ?? base.rushSurcharge,
          revisionFee: overrides.revisionFee ?? base.revisionFee,
        },
      );
    },
    removePricingPointer: () => pricingRepository.setCurrent(null),
    restartOperations: () => {
      const refreshed = createOperations({
        uow,
        gateway,
        clock,
        idSource,
        managerChatId: "900001",
      });
      world.operations = refreshed;
      return refreshed;
    },
    nextUpdateId: () => {
      updateCounter += 1;
      return updateCounter;
    },
  };
  return world;
}

export type Ticket05World = ReturnType<typeof createTicket05World>;

export function makeTicket05Draft(overrides: Record<string, any> = {}) {
  return {
    id: uuid(101),
    customerPhone: CUSTOMER_PHONE,
    service: "proposal_writing",
    state: "draft",
    declarationAcceptedAt: new Date("2026-06-01T08:00:00.000Z"),
    university: "دانشگاه علوم پزشکی تهران",
    degree: "professional_doctorate",
    major: "medicine",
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

export function bindChat(
  world: Ticket05World,
  chatId: string,
  userId: string,
  phone: string,
) {
  world.customers.bind(chatId, userId, phone);
}

export function bindCustomerToOrder(
  world: Ticket05World,
  order: any,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  bindChat(world, chatId, userId, order.customerPhone);
}

export function sendCallback(
  world: Ticket05World,
  data: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  return world.operations.handleUpdate({
    updateId: world.nextUpdateId(),
    kind: "callback_query",
    chatId,
    userId,
    data,
  } as any);
}

export function sendMessage(
  world: Ticket05World,
  text: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  return world.operations.handleUpdate({
    updateId: world.nextUpdateId(),
    kind: "message",
    chatId,
    userId,
    text,
  } as any);
}

export function messagesSince(world: Ticket05World, mark: number) {
  return world.gateway.messages.slice(mark);
}

export function combinedText(messages: any[]) {
  return messages.map((message) => message.text ?? "").join("\n");
}

export function collectButtons(message: any): any[] {
  const buttons: any[] = [];
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value.text === "string" && (
      typeof value.callback_data === "string" ||
      typeof value.callbackData === "string" ||
      typeof value.data === "string"
    )) {
      buttons.push(value);
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(message.replyMarkup ?? message.reply_markup);
  return buttons;
}

export function buttonLabels(message: any): string[] {
  return collectButtons(message).map((button) => button.text);
}

function callbackData(button: any): string {
  return button.callback_data ?? button.callbackData ?? button.data;
}

export function buttonData(message: any, label: string): string {
  const button = collectButtons(message).find((candidate) => candidate.text === label);
  if (!button) {
    throw new Error(
      `button "${label}" not found; labels=${JSON.stringify(buttonLabels(message))}`,
    );
  }
  return callbackData(button);
}

export function hasButtonLabel(message: any, label: string): boolean {
  return buttonLabels(message).includes(label);
}

export function latestOfferPrompt(world: Ticket05World): any {
  for (let index = world.gateway.messages.length - 1; index >= 0; index -= 1) {
    const message = world.gateway.messages[index];
    const labels = buttonLabels(message);
    if (labels.includes("عادی") && labels.includes("عجله دارم")) return message;
  }
  throw new Error("offer prompt with عادی and عجله دارم buttons was not sent");
}

export async function beginPendingOffer(
  world: Ticket05World,
  order: any,
  options: {
    chatId?: string;
    userId?: string;
    title?: string;
  } = {},
) {
  const chatId = options.chatId ?? CUSTOMER_CHAT;
  const title = options.title ?? "عنوان پیشنهادی";
  await world.conversations.save({
    chatId,
    step: "title",
    draftOrderId: order.id,
  } as any);
  const mark = world.gateway.messages.length;
  await sendMessage(world, title, chatId, options.userId ?? CUSTOMER_USER);
  return {
    mark,
    conversation: await world.conversations.get(chatId),
    prompt: latestOfferPrompt(world),
  };
}

export function invoiceEnsureJobs(
  world: Ticket05World,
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
  world: Ticket05World,
  orderId: string,
  purpose = "deposit",
) {
  return world.paymentsRepository
    .invoicesForOrder(orderId)
    .filter((invoice: any) => invoice.purpose === purpose);
}

export async function runDueJobs(
  world: Ticket05World,
  now: Date = world.clock.now(),
): Promise<number> {
  return world.scheduler.runDue(now, async (job: any) => {
    await world.operations.handleJob(job);
  });
}
