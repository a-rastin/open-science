
import { expect } from "vitest";
import { createOperations } from "../../src/app/operations/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createDeliverables } from "../../src/modules/deliverables/index";
import {
  FakeConversationStore,
  FakeCustomers,
  FakeDeliverablesRepository,
  FakeGateway as BaseFakeGateway,
  FakeIdSource,
  FakeOrdersRepository,
  FakeScheduler,
  createClock,
  makeOrder,
  makeStateOrder,
} from "./spec-04-ticket-01-harness";
import { FakePaymentsRepository } from "./spec-04-ticket-02-harness";

export {
  FakeConversationStore,
  FakeCustomers,
  FakeDeliverablesRepository,
  FakeIdSource,
  FakeOrdersRepository,
  FakePaymentsRepository,
  FakeScheduler,
  createClock,
  makeOrder,
  makeStateOrder,
};

export const NOW = new Date("2026-06-15T12:00:00.000Z");
export const LATER = new Date("2026-06-15T13:00:00.000Z");
export const READY_TIME = new Date("2026-06-14T09:00:00.000Z");
export const CUSTOMER_CHAT = "customer-chat-1";
export const CUSTOMER_USER = "customer-user-1";
export const MANAGER_CHAT_ID = "900001";
export const PACKAGE_FILE_NAME = "proposal.zip";
export const DAY_MS = 24 * 60 * 60 * 1000;

const revisionsModule: any = await import(
  "../../src/modules/revisions/index"
).catch(() => null);

function codedError(code: string, message: string): Error {
  const error = new Error(message);
  (error as any).code = code;
  return error;
}

export class FakeGateway extends BaseFakeGateway {
  referenceCalls: any[] = [];
  sendDocumentGate: Promise<void> | null = null;
  sendDocumentError: Error | null = null;

  async sendDocument(input: any) {
    if (typeof input?.uploadPath === "string") {
      return super.sendDocument(input);
    }
    this.referenceCalls.push(structuredClone(input));
    if (this.sendDocumentGate) await this.sendDocumentGate;
    if (this.sendDocumentError) throw this.sendDocumentError;
    return super.sendDocument(input);
  }
}

export class FakeRevisionsRepository {
  requests = new Map<string, any>();
  entitlements = new Map<string, any>();

  snapshot() {
    return {
      requests: new Map(
        [...this.requests.entries()].map(([id, row]) => [id, structuredClone(row)]),
      ),
      entitlements: new Map(
        [...this.entitlements.entries()].map(([id, row]) => [id, structuredClone(row)]),
      ),
    };
  }

  restore(snapshot: any) {
    this.requests = snapshot.requests;
    this.entitlements = snapshot.entitlements;
  }

  private assertActiveRequestUnique(request: any) {
    if (request.status !== "submitted" && request.status !== "confirmed") return;
    for (const existing of this.requests.values()) {
      if (existing.id === request.id) continue;
      if (
        existing.orderId === request.orderId &&
        (existing.status === "submitted" || existing.status === "confirmed")
      ) {
        throw codedError(
          "REVISION_ACTIVE_EXISTS",
          "برای این سفارش یک درخواست بازنگری فعال وجود دارد.",
        );
      }
    }
  }

  async insert(request: any) {
    this.assertActiveRequestUnique(request);
    this.requests.set(request.id, structuredClone(request));
  }

  async update(request: any) {
    if (!this.requests.has(request.id)) throw new Error("Revision Request not found");
    this.assertActiveRequestUnique(request);
    this.requests.set(request.id, structuredClone(request));
  }

  async updateIfStatus(request: any, expectedStatus: string): Promise<boolean> {
    const existing = this.requests.get(request.id);
    if (!existing || existing.status !== expectedStatus) return false;
    this.assertActiveRequestUnique(request);
    this.requests.set(request.id, structuredClone(request));
    return true;
  }

  async getById(id: string) {
    const row = this.requests.get(id);
    return row ? structuredClone(row) : null;
  }

  async findActiveForOrder(orderId: string) {
    for (const row of this.requests.values()) {
      if (
        row.orderId === orderId &&
        (row.status === "submitted" || row.status === "confirmed")
      ) {
        return structuredClone(row);
      }
    }
    return null;
  }

  async listByOrder(orderId: string) {
    return [...this.requests.values()]
      .filter((row) => row.orderId === orderId)
      .map((row) => structuredClone(row));
  }

  async listAll() {
    return [...this.requests.values()].map((row) => structuredClone(row));
  }

  async getEntitlement(orderId: string) {
    const row = this.entitlements.get(orderId);
    return row ? structuredClone(row) : null;
  }

  async insertEntitlement(entitlement: any) {
    if (this.entitlements.has(entitlement.orderId)) {
      throw new Error("order_revision_entitlements order_id must be unique");
    }
    this.entitlements.set(entitlement.orderId, structuredClone(entitlement));
  }

  async spendEntitlement(orderId: string, spentAt: Date): Promise<boolean> {
    const row = this.entitlements.get(orderId);
    if (!row || row.freeRevisionSpentAt !== null) return false;
    this.entitlements.set(
      orderId,
      structuredClone({ ...row, freeRevisionSpentAt: spentAt }),
    );
    return true;
  }

  seedRequest(request: any) {
    this.requests.set(request.id, structuredClone(request));
  }

  seedEntitlement(entitlement: any) {
    this.entitlements.set(entitlement.orderId, structuredClone(entitlement));
  }

  allRequests() {
    return [...this.requests.values()].map((row) => structuredClone(row));
  }

  allEntitlements() {
    return [...this.entitlements.values()].map((row) => structuredClone(row));
  }
}

export interface WorldOptions {
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
  invoices?: any[];
}

export function makeDeliverableVersion(
  orderId: string,
  version = 1,
  overrides: Record<string, any> = {},
) {
  return {
    id: `deliverable-${orderId}-v${version}`,
    orderId,
    version,
    revisionRequestId: null,
    fileName: PACKAGE_FILE_NAME,
    telegramChatId: "-100900002",
    telegramMessageId: 100 + version,
    telegramFileId: `tg-file-${orderId}-v${version}`,
    telegramFileUniqueId: `tg-unique-${orderId}-v${version}`,
    fileSizeBytes: 2048,
    uploadedAt: READY_TIME,
    deliveredAt: READY_TIME,
    ...overrides,
  };
}

export async function seedDeliverable(
  world: ReturnType<typeof createWorld>,
  orderId: string,
  version = 1,
  overrides: Record<string, any> = {},
) {
  const row = makeDeliverableVersion(orderId, version, overrides);
  await world.deliverablesRepository.insert(row);
  return row;
}

export function makeRevisionRequest(orderId: string, overrides: Record<string, any> = {}) {
  const feeRequired = overrides.feeRequired ?? false;
  return {
    id: `revision-${orderId}`,
    orderId,
    status: "submitted",
    contentText: null,
    docxFileId: null,
    docxFileUniqueId: null,
    docxFileName: null,
    docxFileSize: null,
    docxUpdatedAt: null,
    feeRequired,
    feeStars: feeRequired ? 100 : null,
    feeVersion: feeRequired ? 1 : null,
    chargeKind: null,
    confirmedAt: null,
    fulfilledAt: null,
    withdrawnAt: null,
    turnaroundDeadlineAt: null,
    deadlineMissedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function seedRevision(
  world: ReturnType<typeof createWorld>,
  request: any,
) {
  world.revisionsRepository.seedRequest(request);
  return request;
}

export function makeDocx(overrides: Record<string, any> = {}) {
  return {
    fileId: `docx-file-${Math.random().toString(36).slice(2, 8)}`,
    fileUniqueId: `docx-unique-${Math.random().toString(36).slice(2, 8)}`,
    fileName: "revisions.docx",
    fileSize: 4096,
    ...overrides,
  };
}

export function createWorld(options: WorldOptions = {}) {
  if (!revisionsModule || typeof revisionsModule.createRevisions !== "function") {
    throw new Error(
      "Revisions module is not implemented (expected createRevisions in src/modules/revisions/index.ts)",
    );
  }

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
  const revisions = revisionsModule.createRevisions({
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

export function bindOrderCustomer(
  world: ReturnType<typeof createWorld>,
  order: any,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  world.customers.bind(chatId, userId, order.customerPhone);
}

let updateCounter = 0;

export function nextUpdate() {
  updateCounter += 1;
  return updateCounter;
}

export async function sendCustomerMessage(
  world: ReturnType<typeof createWorld>,
  text: string,
  chatId = CUSTOMER_CHAT,
) {
  return world.operations.handleUpdate({
    updateId: nextUpdate(),
    kind: "message",
    chatId,
    userId: CUSTOMER_USER,
    text,
  });
}

export async function sendCustomerDocx(
  world: ReturnType<typeof createWorld>,
  docx: ReturnType<typeof makeDocx>,
  chatId = CUSTOMER_CHAT,
) {
  return world.operations.handleUpdate({
    updateId: nextUpdate(),
    kind: "message",
    chatId,
    userId: CUSTOMER_USER,
    document: docx,
  } as any);
}

export async function sendCustomerCallback(
  world: ReturnType<typeof createWorld>,
  data: string,
  chatId = CUSTOMER_CHAT,
) {
  return world.operations.handleUpdate({
    updateId: nextUpdate(),
    kind: "callback_query",
    chatId,
    userId: CUSTOMER_USER,
    data,
  });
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
  return (button.callback_data ?? button.callbackData ?? button.data) as string;
}

export function textOf(messages: any[]): string {
  return messages.map((message) => message.text ?? "").join("\n");
}

export async function openOrderDetail(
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

export async function findOrderAction(
  world: ReturnType<typeof createWorld>,
  orderId: string,
  actionLabel: string,
): Promise<string> {
  const detail = await openOrderDetail(world, orderId);
  return findButtonData(detail, actionLabel);
}

export async function expectDomainCode(promise: Promise<unknown>, code: string) {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught, `expected rejection with code ${code}`).toBeTruthy();
  expect((caught as any).code).toBe(code);
  expect((caught as any).message).toMatch(/[\u0600-\u06FF]/);
  return caught as Error;
}

export async function expectPersianError(promise: Promise<unknown>) {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught, "expected rejection with a Persian message").toBeTruthy();
  expect((caught as any).message).toMatch(/[\u0600-\u06FF]/);
  return caught as Error;
}

export function dataSnapshot(world: ReturnType<typeof createWorld>) {
  return {
    orders: world.ordersRepository.snapshot(),
    payments: world.paymentsRepository.snapshot(),
    deliverables: world.deliverablesRepository.snapshot(),
    revisions: world.revisionsRepository.snapshot(),
    scheduler: world.scheduler.snapshot(),
    conversations: world.conversations.snapshot(),
  };
}

export function entitlementUnspent(
  world: ReturnType<typeof createWorld>,
  orderId: string,
): boolean {
  const record = world.revisionsRepository.entitlements.get(orderId);
  return !record || record.freeRevisionSpentAt === null || record.freeRevisionSpentAt === undefined;
}

export function forwardJobsFor(world: ReturnType<typeof createWorld>, requestId: string) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.kind === "telegram.send_document" &&
      typeof job.dedupeKey === "string" &&
      job.dedupeKey.startsWith(`revision:${requestId}:docx:`),
  );
}

export function forwardJobFor(
  world: ReturnType<typeof createWorld>,
  requestId: string,
  fileUniqueId: string,
) {
  const key = `revision:${requestId}:docx:${fileUniqueId}`;
  return world.scheduler.jobs.find((job: any) => job.dedupeKey === key);
}

export async function runJob(
  world: ReturnType<typeof createWorld>,
  job: any,
): Promise<void> {
  const handler = (world.operations as any).handleJob;
  if (typeof handler !== "function") {
    throw new Error("Operations.handleJob is not implemented");
  }
  await handler.call(world.operations, job);
}

export async function createSubmittedRevision(
  world: ReturnType<typeof createWorld>,
  orderId: string,
  content: Record<string, any>,
) {
  return world.revisions.submit(orderId, content);
}
