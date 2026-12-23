import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DELIVERY_CHAT_ID,
  LATER,
  NOW,
  PACKAGE_FILE_NAME,
  READY_TIME,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld as createBaseWorld,
  deliveryJobsFor,
  expectDomainCode,
  makeDeliverableVersion,
  makeFinalPayment,
  makeInvoice,
  makeStateOrder,
  seedDeliverable,
  stateSnapshot,
  successfulPaymentUpdate,
} from "./spec-04-ticket-04-harness";
import {
  ALL_ORDER_STATES,
  FINAL_PAYMENT_LABEL,
  READY_NOTICE_TEXT,
  findButtonData,
  findMyOrdersAction,
  hasButtonLabel,
  openOrderDetailFromMyOrders,
  runDueTelegramJobs,
  sendCustomerCallback,
  sendCustomerMessage,
} from "./spec-04-ticket-02-harness";

export {
  ALL_ORDER_STATES,
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DELIVERY_CHAT_ID,
  FINAL_PAYMENT_LABEL,
  LATER,
  NOW,
  PACKAGE_FILE_NAME,
  READY_NOTICE_TEXT,
  READY_TIME,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  deliveryJobsFor,
  expectDomainCode,
  findButtonData,
  findMyOrdersAction,
  hasButtonLabel,
  makeDeliverableVersion,
  makeFinalPayment,
  makeInvoice,
  makeStateOrder,
  openOrderDetailFromMyOrders,
  runDueTelegramJobs,
  seedDeliverable,
  sendCustomerCallback,
  sendCustomerMessage,
  stateSnapshot,
  successfulPaymentUpdate,
};

export const FILE_RETRIEVAL_LABEL = "دریافت فایل‌ها";
export const DELIVERY_MAX_ATTEMPTS = 8;
export const DELIVERY_BACKOFF_MS = 5_000;
export const MAX_RETRY_BACKOFF_MS = 60 * 60 * 1000;

export function telegramError(
  message: string,
  options: {
    errorCode?: number | string;
    method?: string;
    retryable?: boolean;
    retryAfterSeconds?: number;
  } = {},
) {
  const error = new Error(message) as Error & Record<string, unknown>;
  error.method = options.method ?? "sendDocument";
  error.errorCode = options.errorCode ?? 500;
  error.retryable = options.retryable ?? true;
  if (options.retryAfterSeconds !== undefined) {
    error.retryAfterSeconds = options.retryAfterSeconds;
  }
  return error;
}

export function queueDocumentSendError(world: any, error: Error) {
  world.gateway.referenceSendQueue.push({ kind: "error", error });
}

export function queueDocumentSendLoss(world: any, error: Error) {
  world.gateway.referenceSendQueue.push({ kind: "lost", error });
}

function retryAfterMs(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const seconds = (error as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  if (typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  return null;
}

export function deliveryRetryDelayMs(
  job: { backoffMs?: number },
  failedAttempt: number,
  error: unknown,
): number {
  const rateLimitDelay = retryAfterMs(error);
  if (rateLimitDelay !== null) return rateLimitDelay;
  const base =
    typeof job.backoffMs === "number" ? job.backoffMs : DELIVERY_BACKOFF_MS;
  return Math.min(base * 2 ** (failedAttempt - 1), MAX_RETRY_BACKOFF_MS);
}

function installDeliveryGateway(world: any) {
  const gateway = world.gateway;
  const baseSendDocument = gateway.sendDocument.bind(gateway);
  gateway.referenceSendQueue = [];
  gateway.referenceSendAttempts = [];
  gateway.uploadSendAttempts = [];
  gateway.sendDocument = async (input: any) => {
    if (typeof input?.uploadPath === "string") {
      gateway.uploadSendAttempts.push(structuredClone(input));
      return baseSendDocument(input);
    }
    gateway.referenceSendAttempts.push(structuredClone(input));
    const scripted = gateway.referenceSendQueue.shift();
    if (scripted) {
      if (scripted.kind === "error") throw scripted.error;
      if (scripted.kind === "lost") {
        await baseSendDocument(input);
        throw scripted.error ?? new Error("Telegram response lost");
      }
    }
    return baseSendDocument(input);
  };
}

function installDeliveryScheduler(world: any) {
  const scheduler = world.scheduler;
  scheduler.runDue = async (
    now: Date,
    handler: (job: any) => Promise<void>,
  ): Promise<number> => {
    let ran = 0;
    for (const job of scheduler.jobs) {
      if (job.status !== "pending") continue;
      if (new Date(job.runAt).getTime() > now.getTime()) continue;
      job.attempts += 1;
      job.status = "running";
      ran += 1;
      try {
        await handler(job);
        job.lastError = null;
        job.status = "done";
      } catch (error) {
        job.lastError = (error as Error)?.message ?? String(error);
        if (job.attempts >= (job.maxAttempts ?? 1)) {
          job.status = "failed";
        } else {
          job.status = "pending";
          job.runAt = new Date(
            now.getTime() + deliveryRetryDelayMs(job, job.attempts, error),
          );
        }
      }
    }
    return ran;
  };
}

export function createWorld(options: Record<string, any> = {}) {
  const world = createBaseWorld(options as any) as any;
  installDeliveryGateway(world);
  installDeliveryScheduler(world);
  return world;
}

export function finalPaymentScenario(id: string, customerPhone: string) {
  const order = makeStateOrder("awaiting_final_payment", { id, customerPhone });
  const invoice = makeInvoice(order.id, {
    id: `invoice-${id}-final`,
    amountStars: order.finalPaymentStars,
    payload: `os:invoice:invoice-${id}-final`,
  });
  return { order, invoice };
}

export async function settleWithDeliveryJob(
  world: any,
  order: any,
  invoice: any,
  options: {
    telegramPaymentChargeId?: string;
    providerPaymentChargeId?: string;
  } = {},
) {
  await world.operations.handleUpdate(
    successfulPaymentUpdate({
      invoicePayload: invoice.payload,
      totalAmount: invoice.amountStars,
      telegramPaymentChargeId:
        options.telegramPaymentChargeId ?? `tg-${order.id}-final`,
      providerPaymentChargeId:
        options.providerPaymentChargeId ?? `provider-${order.id}-final`,
    }),
  );
}

export function messagesSince(world: any, mark: number): any[] {
  return world.gateway.messages.slice(mark);
}

export function textOf(messages: any[]): string {
  return messages.map((message) => message.text ?? "").join("\n");
}

export function replaceOrderState(world: any, order: any, state: string) {
  world.ordersRepository.seed({
    ...order,
    state,
    cancelledAt: state === "cancelled" ? NOW : null,
  });
}

export function removeDeliverable(world: any, versionId: string) {
  world.deliverablesRepository.rows.delete(versionId);
}
