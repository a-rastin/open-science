import { createOperations } from "../../src/app/operations/index";
import { createDeliverables } from "../../src/modules/deliverables/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { FakeDeliverablesRepository } from "./spec-04-ticket-01-harness";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  NOW,
  FakeConversationStore,
  FakeCustomers,
  FakeIdSource,
  FakeInvoiceScheduler,
  FakePaymentsRepository,
  FakePricingRepository,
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

export {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  FakeConversationStore,
  FakeCustomers,
  FakeIdSource,
  FakeInvoiceScheduler,
  FakePaymentsRepository,
  FakePricingRepository,
  RecordingGateway,
  Ticket05OrdersRepository,
  Ticket05PricingRepository,
  createClock,
  makeTicket05Draft,
  uuid,
};

export const NOW_VALUE = NOW;

export const READY_NOTICE_TEXT = "پروپوزال شما آماده است!";
export const FINAL_PAYMENT_LABEL = "پرداخت تسویه";

export function makeDeliverableRef(overrides: Record<string, any> = {}) {
  return {
    chatId: "-100900002",
    messageId: 1,
    fileId: "tg-file-1",
    fileUniqueId: "tg-unique-1",
    fileName: "proposal.zip",
    fileSize: 2048,
    ...overrides,
  };
}

export function makeInProgressOrder(overrides: Record<string, any> = {}) {
  return makeTicket05Draft({
    id: uuid(6001),
    customerPhone: "+989120006001",
    state: "in_progress",
    title: "عنوان در حال نگارش",
    rush: true,
    quoteVersion: 1,
    totalStars: 950,
    depositStars: 475,
    finalPaymentStars: 475,
    acceptedAt: new Date("2026-06-10T09:00:00.000Z"),
    deadlineAt: new Date("2026-06-25T09:00:00.000Z"),
    readyAt: null,
    ...overrides,
  });
}

export function makeAwaitingFinalOrder(overrides: Record<string, any> = {}) {
  return makeInProgressOrder({
    id: uuid(6002),
    customerPhone: "+989120006002",
    state: "awaiting_final_payment",
    readyAt: new Date("2026-06-14T09:00:00.000Z"),
    ...overrides,
  });
}

export interface Ticket06WorldOptions {
  initialNow?: Date;
  orders?: any[];
  invoices?: any[];
  concurrentTransactions?: boolean;
}

export function createTicket06World(options: Ticket06WorldOptions = {}) {
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const gateway = new RecordingGateway();
  const ordersRepository = new Ticket05OrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const pricingRepository = new Ticket05PricingRepository(true);
  const deliverablesRepository = new FakeDeliverablesRepository();
  const scheduler = new FakeInvoiceScheduler();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();

  for (const order of options.orders ?? []) ordersRepository.seed(order);
  for (const invoice of options.invoices ?? []) {
    paymentsRepository.seedInvoice(invoice);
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
  const payments = createPayments({ repository: paymentsRepository, clock });
  const deliverables = createDeliverables({
    repository: deliverablesRepository,
    gateway,
    clock,
    idSource,
    deliveryChatId: "-100900002",
  } as any);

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
        const deliverablesSnapshot = deliverablesRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          pricingRepository.restore(pricingSnapshot);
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

  let updateCounter = 0;
  let formCounter = 9000;

  const world: any = {
    clock,
    idSource,
    gateway,
    ordersRepository,
    paymentsRepository,
    pricingRepository,
    deliverablesRepository,
    pricing,
    scheduler,
    conversations,
    customers,
    deliverables,
    orders,
    payments,
    uow,
    operations: createOperations({
      uow,
      gateway,
      clock,
      idSource,
      managerChatId: "900001",
    }),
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

export type Ticket06World = ReturnType<typeof createTicket06World>;

export function bindCustomerToOrder(
  world: Ticket06World,
  order: any,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  world.customers.bind(chatId, userId, order.customerPhone);
}

export async function uploadOrderDeliverable(
  world: Ticket06World,
  orderId: string,
  ref: any = makeDeliverableRef(),
) {
  return world.operations.uploadDeliverable(orderId, ref);
}

export function sendCallback(
  world: Ticket06World,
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
  world: Ticket06World,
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

export function sendSuccessfulPayment(
  world: Ticket06World,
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

export function messagesSince(world: Ticket06World, mark: number) {
  return world.gateway.messages.slice(mark);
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
  for (const message of messages) visit(message.replyMarkup);
  return buttons;
}

export function urlButtons(messages: any[]): any[] {
  return allButtons(messages).filter(
    (button) => typeof button.url === "string",
  );
}

export function buttonData(message: any, label: string): string {
  const button = allButtons([message]).find((candidate) => candidate.text === label);
  if (!button) {
    throw new Error(
      `button "${label}" not found; labels=${JSON.stringify(
        allButtons([message]).map((candidate) => candidate.text),
      )}`,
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
      `no button callback data contains "${substring}"; labels=${JSON.stringify(
        allButtons(messages).map((candidate) => candidate.text),
      )}`,
    );
  }
  return button.callback_data ?? button.callbackData ?? button.data;
}

export async function finalPaymentActionFromMyOrders(
  world: Ticket06World,
  orderId: string,
): Promise<string> {
  const listMark = world.gateway.messages.length;
  await sendMessage(world, "سفارش‌های من");
  const listMessages = messagesSince(world, listMark);
  const detailData = buttonDataContaining(listMessages, orderId);
  const detailMark = world.gateway.messages.length;
  await sendCallback(world, detailData);
  const detailMessages = messagesSince(world, detailMark);
  return buttonData(detailMessages[0], FINAL_PAYMENT_LABEL);
}

export function invoiceEnsureJobs(
  world: Ticket06World,
  orderId: string,
  purpose = "final_payment",
) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.kind === "invoice.ensure" &&
      job.dedupeKey === "invoice:" + purpose + ":" + orderId + ":ensure",
  );
}

export function invoicesFor(
  world: Ticket06World,
  orderId: string,
  purpose = "final_payment",
) {
  return world.paymentsRepository
    .invoicesForOrder(orderId)
    .filter((invoice: any) => invoice.purpose === purpose);
}

export function messageJobsForInvoiceLink(
  world: Ticket06World,
  url: string,
) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.kind === "telegram.send_message" &&
      JSON.stringify(job.payload ?? {}).includes(url),
  );
}

export function messagesWithUrl(world: Ticket06World, url: string) {
  return world.gateway.messages.filter((message: any) =>
    urlButtons([message]).some((button) => button.url === url),
  );
}

export function readyNoticeMessages(world: Ticket06World) {
  return world.gateway.messages.filter((message: any) =>
    typeof message.text === "string" &&
    message.text.includes(READY_NOTICE_TEXT),
  );
}

export async function runDueJobs(
  world: Ticket06World,
  now: Date = world.clock.now(),
): Promise<number> {
  return world.scheduler.runDue(now, async (job: any) => {
    await world.operations.handleJob(job);
  });
}
