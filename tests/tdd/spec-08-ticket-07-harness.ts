import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createDeliverables } from "../../src/modules/deliverables/index";
import { createRevisions } from "../../src/modules/revisions/index";
import { FakeDeliverablesRepository } from "./spec-04-ticket-01-harness";
import {
  VALID_ENV,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  SESSION_COOKIE,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
} from "./spec-03-ticket-02-harness";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  FakeConversationStore,
  FakeCustomers,
  FakeIdSource,
  FakeInvoiceScheduler,
  FakePaymentsRepository,
  NOW,
  RecordingGateway,
  createClock,
  uuid,
} from "./spec-08-ticket-04-harness";
import {
  DEFAULT_INVOICE_LIMITS,
  Ticket05OrdersRepository,
  Ticket05PricingRepository,
  makeTicket05Draft,
} from "./spec-08-ticket-05-harness";
import { FakeRevisionsRepository } from "./spec-08-ticket-01-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  FakeConversationStore,
  FakeCustomers,
  FakeIdSource,
  FakeInvoiceScheduler,
  FakePaymentsRepository,
  NOW,
  RecordingGateway,
  SESSION_COOKIE,
  VALID_ENV,
  createClock,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
  uuid,
};

export const NOW_VALUE = NOW;
export const READY_TIME = new Date("2026-06-14T09:00:00.000Z");
export const DAY_MS = 24 * 60 * 60 * 1000;
export const WINDOW_END = new Date(READY_TIME.getTime() + 30 * DAY_MS);
export const JUST_BEYOND_WINDOW = new Date(WINDOW_END.getTime() + 1);

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function persianDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

export class Ticket07RevisionsRepository extends FakeRevisionsRepository {
  snapshot() {
    return {
      rows: new Map(
        [...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]),
      ),
      entitlements: new Map(
        [...this.entitlements.entries()].map(([id, row]) => [
          id,
          structuredClone(row),
        ]),
      ),
    };
  }

  restore(snapshot: any) {
    this.rows = snapshot.rows;
    this.entitlements = snapshot.entitlements;
  }

  seedEntitlement(entitlement: any) {
    this.entitlements.set(entitlement.orderId, structuredClone(entitlement));
  }

  allRequests() {
    return [...this.rows.values()].map((row) => structuredClone(row));
  }

  allEntitlements() {
    return [...this.entitlements.values()].map((row) => structuredClone(row));
  }
}

export class Ticket07PricingRepository extends Ticket05PricingRepository {
  events: string[] = [];

  async getCurrent() {
    this.events.push("getCurrent");
    return super.getCurrent();
  }

  async getVersion(version: number) {
    this.events.push("getVersion:" + version);
    return super.getVersion(version);
  }

  async lockCurrentForShare() {
    this.events.push("lockCurrentForShare");
    const current = await super.getCurrent();
    if (!current) return null;
    return super.getVersion(current.version);
  }

  snapshot() {
    return { ...super.snapshot(), events: [...this.events] };
  }

  restore(snapshot: any) {
    super.restore(snapshot);
    this.events = [...(snapshot.events ?? [])];
  }
}

export function makeDeliveredOrder(overrides: Record<string, any> = {}) {
  return makeTicket05Draft({
    id: uuid(7001),
    customerPhone: "+989120007001",
    state: "delivered",
    title: "عنوان تحویل‌شده",
    rush: false,
    quoteVersion: 1,
    totalStars: 800,
    depositStars: 400,
    finalPaymentStars: 400,
    acceptedAt: new Date("2026-06-02T09:00:00.000Z"),
    deadlineAt: new Date("2026-06-20T09:00:00.000Z"),
    readyAt: READY_TIME,
    ...overrides,
  });
}

export function makeDocx(overrides: Record<string, any> = {}) {
  return {
    fileId: "docx-file-1",
    fileUniqueId: "docx-unique-1",
    fileName: "revisions.docx",
    fileSize: 4096,
    ...overrides,
  };
}

export function makeUploadRef(overrides: Record<string, any> = {}) {
  return {
    chatId: "-100900002",
    messageId: 1,
    fileId: "tg-revision-file-1",
    fileUniqueId: "tg-revision-unique-1",
    fileName: "revision.zip",
    fileSize: 2048,
    ...overrides,
  };
}

export function seedDeliveredVersion(
  world: any,
  orderId: string,
  deliveredAt: Date = READY_TIME,
  version = 1,
) {
  const row = {
    id: "deliverable-" + orderId + "-v" + version,
    orderId,
    version,
    revisionRequestId: null,
    fileName: "proposal.zip",
    telegramChatId: "-100900002",
    telegramMessageId: 100 + version,
    telegramFileId: "tg-file-" + orderId + "-v" + version,
    telegramFileUniqueId: "tg-unique-" + orderId + "-v" + version,
    fileSizeBytes: 2048,
    uploadedAt: deliveredAt,
    deliveredAt,
  };
  return world.deliverablesRepository.insert(row).then(() => row);
}

export interface Ticket07WorldOptions {
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
  invoices?: any[];
  deliverables?: any[];
  concurrentTransactions?: boolean;
}

export function createTicket07World(options: Ticket07WorldOptions = {}) {
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const gateway = new RecordingGateway();
  const ordersRepository = new Ticket05OrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const pricingRepository = new Ticket07PricingRepository(true);
  const deliverablesRepository = new FakeDeliverablesRepository();
  const revisionsRepository = new Ticket07RevisionsRepository();
  const scheduler = new FakeInvoiceScheduler();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();

  for (const order of options.orders ?? []) ordersRepository.seed(order);
  for (const invoice of options.invoices ?? []) {
    paymentsRepository.seedInvoice(invoice);
  }
  for (const payment of options.payments ?? []) {
    paymentsRepository.seedPayment(payment);
  }
  for (const deliverable of options.deliverables ?? []) {
    void deliverablesRepository.insert(deliverable);
  }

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
    pricing,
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
  } as any;

  let queue: Promise<unknown> = Promise.resolve();
  const uow = {
    run<T>(work: (current: typeof scope) => Promise<T>): Promise<T> {
      if (options.concurrentTransactions) return work(scope);
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const paymentsSnapshot = paymentsRepository.snapshot();
        const pricingSnapshot = pricingRepository.snapshot();
        const deliverablesSnapshot = deliverablesRepository.snapshot();
        const revisionsSnapshot = revisionsRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          pricingRepository.restore(pricingSnapshot);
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

  const config = parseConfig(VALID_ENV);
  const managerAuthRepository = new FakeManagerAuthRepository();
  const oneTimeCodeSource = new FakeOneTimeCodeSource();
  const managerAuth = createManagerAuthentication({
    repository: managerAuthRepository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });

  function buildOperations() {
    return createOperations({
      uow,
      gateway,
      clock,
      idSource,
      managerChatId: "900001",
    });
  }

  function buildApp(operations: any) {
    return createServer({
      config,
      managerAuth,
      gateway,
      clock,
      pricing,
      orders,
      payments,
      deliverables,
      revisions,
      operations,
    } as any);
  }

  let updateCounter = 0;
  let formCounter = 9000;

  const world: any = {
    clock,
    idSource,
    gateway,
    config,
    managerAuth,
    managerAuthRepository,
    repository: managerAuthRepository,
    oneTimeCodeSource,
    ordersRepository,
    paymentsRepository,
    pricingRepository,
    deliverablesRepository,
    revisionsRepository,
    pricing,
    scheduler,
    conversations,
    customers,
    deliverables,
    orders,
    payments,
    revisions,
    uow,
    operations: null,
    app: null,
    publishPrices: async (overrides: Record<string, number> = {}) => {
      const current = await pricingRepository.getCurrent();
      const base = current ?? {
        professionalBase: 800,
        clinicalBase: 1000,
        rushSurcharge: 150,
        revisionFee: 100,
      };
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
      world.operations = buildOperations();
      world.app = buildApp(world.operations);
      return world.operations;
    },
    nextUpdateId: () => {
      updateCounter += 1;
      return updateCounter;
    },
  };
  world.operations = buildOperations();
  world.app = buildApp(world.operations);
  return world;
}

export type Ticket07World = ReturnType<typeof createTicket07World>;

export function createDeliveredTicket07World(
  id: number,
  options: {
    initialNow?: Date;
    deliveredAt?: Date;
    orderOverrides?: Record<string, any>;
  } = {},
) {
  const order = makeDeliveredOrder({
    id: uuid(id),
    customerPhone: "+98912" + String(id).padStart(7, "0"),
    ...(options.orderOverrides ?? {}),
  });
  const world = createTicket07World({
    initialNow: options.initialNow ?? NOW,
    orders: [order],
  });
  const deliveredAt = options.deliveredAt ?? READY_TIME;
  return seedDeliveredVersion(world, order.id, deliveredAt).then(() => {
    bindCustomerToOrder(world, order);
    return { world, order };
  });
}

export function bindCustomerToOrder(
  world: Ticket07World,
  order: any,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  world.customers.bind(chatId, userId, order.customerPhone);
}

export function sendMessage(
  world: Ticket07World,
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

export function sendDocx(
  world: Ticket07World,
  docx: ReturnType<typeof makeDocx>,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  return world.operations.handleUpdate({
    updateId: world.nextUpdateId(),
    kind: "message",
    chatId,
    userId,
    document: docx,
  } as any);
}

export function sendCallback(
  world: Ticket07World,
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

export function sendPreCheckout(
  world: Ticket07World,
  input: {
    preCheckoutQueryId: string;
    invoicePayload: string;
    totalAmount: number;
    currency?: string;
    chatId?: string;
    userId?: string;
  },
) {
  return world.operations.handleUpdate({
    updateId: world.nextUpdateId(),
    kind: "pre_checkout_query",
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    preCheckoutQueryId: input.preCheckoutQueryId,
  } as any);
}

export function sendSuccessfulPayment(
  world: Ticket07World,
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
    updateId: world.nextUpdateId(),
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

export function messagesSince(world: Ticket07World, mark: number) {
  return world.gateway.messages.slice(mark);
}

export function combinedText(messages: any[]) {
  return messages.map((message) => message.text ?? "").join("\n");
}

export function allButtons(messages: any[]): any[] {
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
  for (const message of messages) {
    visit(message.replyMarkup);
    visit(message.reply_markup);
  }
  return buttons;
}

export function urlButtons(messages: any[]): any[] {
  return allButtons(messages).filter(
    (button) => typeof button.url === "string",
  );
}

export function buttonData(messages: any[], label: string): string {
  const button = allButtons(messages).find(
    (candidate) => candidate.text === label,
  );
  if (!button) {
    throw new Error(
      'button "' +
        label +
        '" not found; labels=' +
        JSON.stringify(allButtons(messages).map((candidate) => candidate.text)),
    );
  }
  return button.callback_data ?? button.callbackData ?? button.data;
}

export function buttonDataContaining(messages: any[], substring: string): string {
  const button = allButtons(messages).find((candidate) => {
    const data = candidate.callback_data ?? candidate.callbackData ?? candidate.data;
    return typeof data === "string" && data.includes(substring);
  });
  if (!button) {
    throw new Error(
      'no button callback data contains "' +
        substring +
        '"; labels=' +
        JSON.stringify(allButtons(messages).map((candidate) => candidate.text)),
    );
  }
  return button.callback_data ?? button.callbackData ?? button.data;
}

export async function openOrderDetail(
  world: Ticket07World,
  orderId: string,
): Promise<any[]> {
  const listMark = world.gateway.messages.length;
  await sendMessage(world, "سفارش‌های من");
  const listMessages = messagesSince(world, listMark);
  const detailData = buttonDataContaining(listMessages, orderId);
  const detailMark = world.gateway.messages.length;
  await sendCallback(world, detailData);
  return messagesSince(world, detailMark);
}

export async function startRevisionIntake(
  world: Ticket07World,
  orderId: string,
) {
  const detail = await openOrderDetail(world, orderId);
  const data = buttonData(detail, "درخواست بازنگری");
  const mark = world.gateway.messages.length;
  await sendCallback(world, data);
  return messagesSince(world, mark);
}

export function invoiceEnsureJobs(
  world: Ticket07World,
  revisionRequestId: string,
) {
  const dedupeKey = "invoice:revision_fee:" + revisionRequestId + ":ensure";
  return world.scheduler.jobs.filter(
    (job: any) => job.kind === "invoice.ensure" && job.dedupeKey === dedupeKey,
  );
}

export function revisionFeeInvoices(world: Ticket07World, orderId: string) {
  return world.paymentsRepository
    .invoicesForOrder(orderId)
    .filter((invoice: any) => invoice.purpose === "revision_fee");
}

export function paymentMessagesForInvoice(
  world: Ticket07World,
  invoice: { telegramInvoiceLink: string },
  chatId = CUSTOMER_CHAT,
) {
  return world.gateway.messages.filter(
    (message: any) =>
      message.chatId === chatId &&
      urlButtons([message]).some(
        (button) => button.url === invoice.telegramInvoiceLink,
      ),
  );
}

export function messageJobsForInvoiceLink(
  world: Ticket07World,
  url: string,
) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.kind === "telegram.send_message" &&
      JSON.stringify(job.payload ?? {}).includes(url),
  );
}

export function deadlineJobsFor(
  world: Ticket07World,
  revisionRequestId: string,
) {
  return world.scheduler.jobs.filter(
    (job: any) => job.dedupeKey === "revision:" + revisionRequestId + ":deadline",
  );
}

export async function runDueJobs(
  world: Ticket07World,
  now: Date = world.clock.now(),
): Promise<number> {
  return world.scheduler.runDue(now, async (job: any) => {
    await world.operations.handleJob(job);
  });
}

export async function loginManager(world: Ticket07World) {
  return loginViaHttp(world as any);
}

export function postConfirmRevision(
  world: Ticket07World,
  login: { rawSessionToken: string; csrfToken: string },
  revisionId: string,
) {
  return postForm(
    world.app,
    "/manager/revisions/" + encodeURIComponent(revisionId) + "/confirm",
    { csrf_token: login.csrfToken },
    { cookie: SESSION_COOKIE + "=" + login.rawSessionToken },
  );
}

export function getManagerOrderPage(
  world: Ticket07World,
  login: { rawSessionToken: string },
  orderId: string,
) {
  return getWithSession(
    world.app,
    "/manager/orders/" + encodeURIComponent(orderId),
    login.rawSessionToken,
  );
}

export function getManagerRevisionsPage(
  world: Ticket07World,
  login: { rawSessionToken: string },
) {
  return getWithSession(world.app, "/manager/revisions", login.rawSessionToken);
}
