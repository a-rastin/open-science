import { createOperations } from "../../src/app/operations/index";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DELIVERY_CHAT_ID,
  LATER,
  NOW,
  PACKAGE_FILE_NAME,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld as createBaseWorld,
  makeInvoice,
  makeStateOrder,
} from "./spec-04-ticket-02-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DELIVERY_CHAT_ID,
  DomainError,
  LATER,
  NOW,
  PACKAGE_FILE_NAME,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  makeInvoice,
  makeStateOrder,
} from "./spec-04-ticket-02-harness";
export { makeFinalPayment, preCheckoutUpdate } from "./spec-04-ticket-03-harness";

export const READY_TIME = new Date("2026-06-14T09:00:00.000Z");

export class FakeLogger {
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

export function createWorld(options: Record<string, any> = {}) {
  const world = createBaseWorld(options as any);
  const logger = new FakeLogger();
  const operations = createOperations({
    uow: world.uow,
    gateway: world.gateway,
    clock: world.clock,
    idSource: world.idSource,
    logger,
  } as any);
  return { ...world, logger, operations };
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
    telegramChatId: DELIVERY_CHAT_ID,
    telegramMessageId: 100 + version,
    telegramFileId: `tg-file-${orderId}-v${version}`,
    telegramFileUniqueId: `tg-unique-${orderId}-v${version}`,
    fileSizeBytes: 2048,
    uploadedAt: READY_TIME,
    deliveredAt: null,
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

export function successfulPaymentUpdate(input: Record<string, any>) {
  return {
    updateId: input.updateId ?? 1,
    kind: "successful_payment" as const,
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    telegramPaymentChargeId: input.telegramPaymentChargeId ?? "tg-final-charge-1",
    providerPaymentChargeId:
      input.providerPaymentChargeId ?? "provider-final-charge-1",
  };
}

export async function recordFinalPayment(orders: any, orderId: string) {
  const method = orders?.recordFinalPayment;
  if (typeof method !== "function") {
    throw new Error("Orders.recordFinalPayment is not implemented");
  }
  return method.call(orders, orderId);
}

export function stateSnapshot(world: ReturnType<typeof createWorld>) {
  return {
    orders: world.ordersRepository.snapshot(),
    payments: world.paymentsRepository.snapshot(),
    deliverables: world.deliverablesRepository.snapshot(),
    scheduler: world.scheduler.snapshot(),
    conversations: world.conversations.snapshot(),
  };
}

export function anomalyRecords(world: ReturnType<typeof createWorld>) {
  return world.logger.records.filter(
    (record) => record.level === "warn" || record.level === "error",
  );
}

export function hasPaymentAnomaly(world: ReturnType<typeof createWorld>) {
  return anomalyRecords(world).some((record) =>
    record.args.some(
      (arg) =>
        arg !== null &&
        typeof arg === "object" &&
        (arg as any).event === "payment_anomaly",
    ),
  );
}

export function deliveryJobsFor(
  world: ReturnType<typeof createWorld>,
  orderId: string,
  version: number,
) {
  return world.scheduler.jobs.filter(
    (job: any) => job.dedupeKey === `deliver:${orderId}:${version}`,
  );
}

export async function expectDomainCode(promise: Promise<unknown>, code: string) {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  if (!caught) throw new Error(`expected rejection with code ${code}`);
  const error = caught as Error & { code?: string };
  if (error.code !== code) {
    throw new Error(`expected code ${code}, got ${error.code}: ${error.message}`);
  }
  if (!/[\u0600-\u06FF]/.test(error.message)) {
    throw new Error(`expected Persian error message, got: ${error.message}`);
  }
  return error;
}
