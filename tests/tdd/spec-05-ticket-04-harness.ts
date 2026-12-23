import { expect } from "vitest";
import { createOperations } from "../../src/app/operations/index";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  MANAGER_CHAT_ID,
  OUTSIDE_WINDOW,
  createDeliveredBotWorld,
  makeRevisionFeeInvoice,
  makeRevisionRequest,
  runDueJobs,
  seedRevision,
  textOf,
} from "./spec-05-ticket-02-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  LATER,
  MANAGER_CHAT_ID,
  NOW,
  OUTSIDE_WINDOW,
  READY_TIME,
  dataSnapshot,
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  makeRevisionRequest,
  revisionFeeInvoicesFor,
  runDueJobs,
  seedRevision,
  textOf,
} from "./spec-05-ticket-02-harness";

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

type BaseWorld = Awaited<ReturnType<typeof createDeliveredBotWorld>>["world"];

export function withLogger(world: BaseWorld, logger: FakeLogger) {
  const operations = createOperations({
    uow: world.uow,
    gateway: world.gateway,
    clock: world.clock,
    idSource: world.idSource,
    managerChatId: MANAGER_CHAT_ID,
    logger,
  } as any);
  return { ...world, operations, logger };
}

export type SettlementWorld = ReturnType<typeof withLogger>;

export interface RevisionFeeSettlementOptions {
  initialNow?: Date;
  requestOverrides?: Record<string, any>;
  invoiceOverrides?: Record<string, any>;
  withInvoice?: boolean;
  payments?: any[];
}

export async function createRevisionFeeWorld(
  id: string,
  options: RevisionFeeSettlementOptions = {},
) {
  const initialNow = options.initialNow ?? OUTSIDE_WINDOW;
  const base = await createDeliveredBotWorld(id, initialNow);
  const logger = new FakeLogger();
  const world = withLogger(base.world, logger);
  const order = base.order;
  const request = seedRevision(
    world,
    makeRevisionRequest(order.id, {
      id: `revision-${id}`,
      contentText: "درخواست بازنگری با هزینه",
      feeRequired: true,
      createdAt: initialNow,
      updatedAt: initialNow,
      ...(options.requestOverrides ?? {}),
    }),
  );

  let invoice: any = null;
  if (options.withInvoice !== false) {
    invoice = makeRevisionFeeInvoice(order.id, request.id, {
      ...(options.invoiceOverrides ?? {}),
    });
    await world.paymentsRepository.insertInvoice(invoice);
  }
  for (const payment of options.payments ?? []) {
    world.paymentsRepository.seedPayment(payment);
  }
  return { world, order, request, invoice };
}

let paymentUpdateSequence = 0;

export interface RevisionFeePaymentInput {
  invoicePayload: string;
  totalAmount?: number;
  currency?: string;
  chargeId?: string;
  providerChargeId?: string;
  userId?: string;
  chatId?: string;
  updateId?: number;
}

export function successfulPaymentUpdate(input: RevisionFeePaymentInput) {
  paymentUpdateSequence += 1;
  const chargeId = input.chargeId ?? `tg-revision-charge-${paymentUpdateSequence}`;
  return {
    updateId: input.updateId ?? paymentUpdateSequence,
    kind: "successful_payment" as const,
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount ?? 100,
    invoicePayload: input.invoicePayload,
    telegramPaymentChargeId: chargeId,
    providerPaymentChargeId: input.providerChargeId ?? `provider-${chargeId}`,
  };
}

export async function sendSuccessfulPayment(
  world: SettlementWorld,
  input: RevisionFeePaymentInput,
) {
  return world.operations.handleUpdate(successfulPaymentUpdate(input));
}

export async function revisionFeePayments(
  world: SettlementWorld,
  orderId: string,
) {
  const payments = await world.payments.listForOrder(orderId);
  return payments.filter((payment: any) => payment.purpose === "revision_fee");
}

export async function customerRepliesSince(
  world: SettlementWorld,
  mark: number,
): Promise<any[]> {
  await runDueJobs(world);
  return world.gateway.messages
    .slice(mark)
    .filter((message: any) => message.chatId === CUSTOMER_CHAT);
}

export async function customerReplyTextSince(
  world: SettlementWorld,
  mark: number,
): Promise<string> {
  return textOf(await customerRepliesSince(world, mark));
}

export function anomalyRecords(world: SettlementWorld) {
  return world.logger.records.filter(
    (record) => record.level === "warn" || record.level === "error",
  );
}

export function hasPaymentAnomaly(world: SettlementWorld) {
  return anomalyRecords(world).some((record) =>
    record.args.some(
      (arg) =>
        arg !== null &&
        typeof arg === "object" &&
        (arg as any).event === "payment_anomaly",
    ),
  );
}

export function expectPersianFeeReply(text: string) {
  expect(text).toMatch(/[\u0600-\u06FF]/);
  expect(text).toMatch(/هزینه|بازنگری/);
  expect(text).toMatch(/تأیید|مدیر|در انتظار/);
}
