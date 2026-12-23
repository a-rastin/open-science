import { expect } from "vitest";
import { createOperations } from "../../src/app/operations/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createDeliverables } from "../../src/modules/deliverables/index";
import { createRevisions } from "../../src/modules/revisions/index";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DAY_MS,
  LATER,
  MANAGER_CHAT_ID,
  NOW,
  PACKAGE_FILE_NAME,
  READY_TIME,
  FakeConversationStore,
  FakeCustomers,
  FakeDeliverablesRepository,
  FakeGateway as Ticket01FakeGateway,
  FakeIdSource,
  FakeOrdersRepository,
  FakePaymentsRepository,
  FakeRevisionsRepository,
  FakeScheduler,
  bindOrderCustomer,
  collectButtons,
  createClock,
  dataSnapshot,
  expectDomainCode,
  expectPersianError,
  findButtonData,
  findButtonDataContaining,
  findOrderAction,
  forwardJobFor,
  forwardJobsFor,
  hasButtonLabel,
  makeDocx,
  makeOrder,
  makeRevisionRequest,
  makeStateOrder,
  openOrderDetail,
  runJob,
  seedDeliverable,
  seedRevision,
  sendCustomerCallback,
  sendCustomerDocx,
  sendCustomerMessage,
  textOf,
} from "./spec-05-ticket-01-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DAY_MS,
  LATER,
  MANAGER_CHAT_ID,
  NOW,
  PACKAGE_FILE_NAME,
  READY_TIME,
  FakeConversationStore,
  FakeCustomers,
  FakeDeliverablesRepository,
  FakeIdSource,
  FakeOrdersRepository,
  FakePaymentsRepository,
  FakeRevisionsRepository,
  FakeScheduler,
  bindOrderCustomer,
  collectButtons,
  createClock,
  dataSnapshot,
  expectDomainCode,
  expectPersianError,
  findButtonData,
  findButtonDataContaining,
  findOrderAction,
  forwardJobFor,
  forwardJobsFor,
  hasButtonLabel,
  makeDocx,
  makeOrder,
  makeRevisionRequest,
  makeStateOrder,
  openOrderDetail,
  runJob,
  seedDeliverable,
  seedRevision,
  sendCustomerCallback,
  sendCustomerDocx,
  sendCustomerMessage,
  textOf,
};

export const OUTSIDE_WINDOW = new Date(READY_TIME.getTime() + 30 * DAY_MS + 1);

export class FakeGateway extends Ticket01FakeGateway {
  createInvoiceLinkError: Error | null = null;
  createInvoiceLinkAttempts = 0;
  sendMessageFailurePredicate: ((input: any) => boolean) | null = null;
  sendMessageFailure: Error | null = null;

  async createInvoiceLink(input: any) {
    this.createInvoiceLinkAttempts += 1;
    if (this.createInvoiceLinkError) throw this.createInvoiceLinkError;
    return super.createInvoiceLink(input);
  }

  async sendMessage(input: any) {
    if (this.sendMessageFailurePredicate?.(input)) {
      throw this.sendMessageFailure ?? new Error("Telegram is unavailable");
    }
    return super.sendMessage(input);
  }
}

export interface WorldOptions {
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
  invoices?: any[];
}

export function createWorld(options: WorldOptions = {}) {
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const gateway = new FakeGateway();
  const ordersRepository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const deliverablesRepository = new FakeDeliverablesRepository();
  const revisionsRepository = new FakeRevisionsRepository();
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
    deliveryChatId: "-100900002",
  } as any);
  const revisions = createRevisions({
    repository: revisionsRepository,
    orders,
    deliverables,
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
  };

  let queue: Promise<unknown> = Promise.resolve();
  const uow = {
    run<T>(work: (current: typeof scope) => Promise<T>): Promise<T> {
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const paymentsSnapshot = paymentsRepository.snapshot();
        const deliverablesSnapshot = deliverablesRepository.snapshot();
        const revisionsSnapshot = revisionsRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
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

  const operations = createOperations({
    uow,
    gateway,
    clock,
    idSource,
    managerChatId: MANAGER_CHAT_ID,
  } as any);

  return {
    clock,
    idSource,
    gateway,
    ordersRepository,
    paymentsRepository,
    deliverablesRepository,
    revisionsRepository,
    scheduler,
    conversations,
    customers,
    orders,
    payments,
    deliverables,
    revisions,
    uow,
    operations,
  };
}

export async function createDeliveredBotWorld(
  id: string,
  initialNow = NOW,
) {
  const order = makeStateOrder("delivered", {
    id,
    readyAt: READY_TIME,
    title: `سفارش ${id}`,
  });
  const world = createWorld({ initialNow, orders: [order] });
  await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
  bindOrderCustomer(world, order);
  return { world, order };
}

export async function startRevisionIntake(
  world: ReturnType<typeof createWorld>,
  orderId: string,
) {
  const data = await findOrderAction(world, orderId, "درخواست بازنگری");
  const mark = world.gateway.messages.length;
  await sendCustomerCallback(world, data);
  return world.gateway.messages.slice(mark);
}

export function makeRevisionFeeInvoice(
  orderId: string,
  revisionRequestId: string,
  overrides: Record<string, any> = {},
) {
  const id = overrides.id ?? `invoice-${revisionRequestId}-fee`;
  return {
    orderId,
    revisionRequestId,
    purpose: "revision_fee" as const,
    amountStars: 100,
    createdAt: NOW,
    ...overrides,
    id,
    payload: overrides.payload ?? `os:invoice:${id}`,
    telegramInvoiceLink:
      overrides.telegramInvoiceLink ?? `https://t.me/$${id}`,
  };
}

export function makeRevisionFeePayment(
  orderId: string,
  revisionRequestId: string,
  overrides: Record<string, any> = {},
) {
  const id = overrides.id ?? `payment-${revisionRequestId}-fee`;
  return {
    orderId,
    revisionRequestId,
    purpose: "revision_fee" as const,
    amountStars: 100,
    telegramUserId: CUSTOMER_USER,
    paidAt: NOW,
    appliedAt: NOW,
    refundedAt: null,
    createdAt: NOW,
    ...overrides,
    id,
    telegramPaymentChargeId:
      overrides.telegramPaymentChargeId ?? `tg-charge-${id}`,
    providerPaymentChargeId:
      overrides.providerPaymentChargeId ?? `provider-charge-${id}`,
  };
}

export function revisionFeeInvoicesFor(
  world: ReturnType<typeof createWorld>,
  orderId: string,
) {
  return world.paymentsRepository
    .invoicesForOrder(orderId)
    .filter((invoice: any) => invoice.purpose === "revision_fee");
}

export function callbackButtons(messages: any[]): any[] {
  return collectButtons(messages).filter(
    (button: any) =>
      typeof (button.callback_data ?? button.callbackData ?? button.data) ===
      "string",
  );
}

export function payActionButtons(messages: any[]): any[] {
  return callbackButtons(messages).filter(
    (button: any) =>
      typeof button.text === "string" && /پرداخت/.test(button.text),
  );
}

export function hasPayAction(messages: any[]): boolean {
  return payActionButtons(messages).length > 0;
}

export function findPayActionData(messages: any[]): string {
  const button = payActionButtons(messages)[0];
  if (!button) {
    throw new Error(
      `revision fee pay action not found; labels=${JSON.stringify(
        collectButtons(messages).map((candidate: any) => candidate.text),
      )}`,
    );
  }
  return (
    button.callback_data ?? button.callbackData ?? button.data
  ) as string;
}

export function urlButtons(messages: any[]): any[] {
  return collectButtons(messages).filter(
    (button: any) => typeof button.url === "string",
  );
}

export function revisionFeePaymentMessages(
  world: ReturnType<typeof createWorld>,
  invoice: { telegramInvoiceLink: string },
  chatId = CUSTOMER_CHAT,
) {
  return world.gateway.messages.filter(
    (message: any) =>
      message.chatId === chatId &&
      collectButtons([message]).some(
        (button: any) =>
          typeof button.url === "string" &&
          button.url === invoice.telegramInvoiceLink,
      ),
  );
}

export function revisionFeePaymentJobs(
  world: ReturnType<typeof createWorld>,
  invoice: { telegramInvoiceLink: string },
) {
  return world.scheduler.jobs.filter((job: any) => {
    if (job.kind !== "telegram.send_message") return false;
    const payload = job.payload;
    return (
      collectButtons([payload]).some(
        (button: any) =>
          typeof button.url === "string" &&
          button.url === invoice.telegramInvoiceLink,
      ) ||
      (typeof payload?.text === "string" &&
        payload.text.includes(invoice.telegramInvoiceLink)) ||
      JSON.stringify(payload ?? "").includes(invoice.telegramInvoiceLink)
    );
  });
}

export function expectRevisionFeePaymentMessage(
  message: any,
  invoice: { telegramInvoiceLink: string },
) {
  expect(message).toBeTruthy();
  expect(message.chatId).toBe(CUSTOMER_CHAT);
  expect(typeof message.text).toBe("string");
  expect(message.text).toMatch(/[\u0600-\u06FF]/);
  expect(message.text).toMatch(/هزینه|بازنگری/);
  const linkButtons = collectButtons([message]).filter(
    (button: any) =>
      typeof button.url === "string" &&
      button.url === invoice.telegramInvoiceLink,
  );
  expect(linkButtons).toHaveLength(1);
}

export async function runDueJobs(
  world: ReturnType<typeof createWorld>,
  now: Date = world.clock.now(),
): Promise<number> {
  const handler = (world.operations as any).handleJob;
  if (typeof handler !== "function") {
    throw new Error("Operations.handleJob is not implemented");
  }
  return world.scheduler.runDue(now, async (job: any) => {
    await handler.call(world.operations, job);
  });
}
