import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DAY_MS,
  LATER,
  MANAGER_CHAT_ID,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  makeRevisionRequest,
  makeStateOrder,
  seedDeliverable,
  seedRevision,
} from "./spec-05-ticket-01-harness";
import {
  OUTSIDE_WINDOW,
  createWorld as createBaseWorld,
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  revisionFeePaymentJobs,
} from "./spec-05-ticket-02-harness";
import {
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cookieValue,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
} from "./spec-03-ticket-02-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DAY_MS,
  LATER,
  MANAGER_CHAT_ID,
  NOW,
  OUTSIDE_WINDOW,
  READY_TIME,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  bindOrderCustomer,
  cookieValue,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  makeRevisionRequest,
  makeStateOrder,
  postForm,
  revisionFeePaymentJobs,
  seedDeliverable,
  seedRevision,
};

export const WINDOW_END = new Date(READY_TIME.getTime() + 30 * DAY_MS);
export const TURNAROUND_MS = 4 * 24 * 60 * 60 * 1000;
export const CONFIRM_TIME = new Date("2026-06-20T10:00:00.000Z");
export const FLASH_COOKIE = "os_manager_flash";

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

export interface WorldOptions {
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
  invoices?: any[];
}

export function createDashboardWorld(options: WorldOptions = {}) {
  const base = createBaseWorld(options as any);
  const managerAuthRepository = new FakeManagerAuthRepository();
  const oneTimeCodeSource = new FakeOneTimeCodeSource([]);
  const config = parseConfig(VALID_ENV);
  const managerAuth = createManagerAuthentication({
    repository: managerAuthRepository,
    clock: base.clock,
    idSource: base.idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const logger = new FakeLogger();
  const operations = createOperations({
    uow: base.uow,
    gateway: base.gateway,
    clock: base.clock,
    idSource: base.idSource,
    managerChatId: MANAGER_CHAT_ID,
    logger,
  } as any);
  const app = createServer({
    config,
    managerAuth,
    gateway: base.gateway,
    clock: base.clock,
    orders: base.orders,
    payments: base.payments,
    deliverables: base.deliverables,
    revisions: base.revisions,
    operations,
  } as any);
  return {
    ...base,
    operations,
    logger,
    config,
    managerAuth,
    managerAuthRepository,
    repository: managerAuthRepository,
    oneTimeCodeSource,
    app,
  };
}

export type DashboardWorld = ReturnType<typeof createDashboardWorld>;

export async function loggedInWorld(options: WorldOptions = {}) {
  const world = createDashboardWorld(options);
  const login = await loginViaHttp(world as any);
  return { world, login };
}

export async function createDeliveredWorld(
  id: string,
  options: { initialNow?: Date; customerPhone?: string; orderOverrides?: Record<string, any> } = {},
) {
  const order = makeStateOrder("delivered", {
    id,
    readyAt: READY_TIME,
    title: `سفارش ${id}`,
    ...(options.customerPhone ? { customerPhone: options.customerPhone } : {}),
    ...(options.orderOverrides ?? {}),
  });
  const world = createDashboardWorld({
    initialNow: options.initialNow ?? NOW,
    orders: [order],
  });
  await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
  bindOrderCustomer(world, order);
  return { world, order };
}

export async function submitRevision(
  world: DashboardWorld,
  orderId: string,
  content: Record<string, any> = { text: "درخواست بازنگری" },
) {
  return world.revisions.submit(orderId, content as any);
}

export async function confirmRevision(world: DashboardWorld, revisionId: string) {
  const operation = (world.operations as any).confirmRevision;
  if (typeof operation !== "function") {
    throw new Error(
      "Operations.confirmRevision is not implemented (expected createOperations to expose confirmRevision)",
    );
  }
  return operation.call(world.operations, revisionId);
}

export function getRevisionsPage(world: DashboardWorld, rawSessionToken: string) {
  return getWithSession(world.app, "/manager/revisions", rawSessionToken);
}

export function confirmRevisionPath(revisionId: string): string {
  return `/manager/revisions/${encodeURIComponent(revisionId)}/confirm`;
}

export function postConfirmRevision(
  world: DashboardWorld,
  rawSessionToken: string,
  revisionId: string,
  csrfToken?: string,
) {
  const fields: Record<string, string> = {};
  if (csrfToken !== undefined) fields.csrf_token = csrfToken;
  return postForm(world.app, confirmRevisionPath(revisionId), fields, {
    cookie: `${SESSION_COOKIE}=${rawSessionToken}`,
  });
}

export function deadlineJobsFor(world: DashboardWorld, revisionId: string) {
  return world.scheduler.jobs.filter(
    (job: any) => job.dedupeKey === `revision:${revisionId}:deadline`,
  );
}

export function reloadRequest(world: DashboardWorld, revisionId: string) {
  return world.revisions.get(revisionId);
}

export function getEntitlement(world: DashboardWorld, orderId: string) {
  return world.revisionsRepository.getEntitlement(orderId);
}

export function snapshotWorld(world: DashboardWorld) {
  return {
    orders: world.ordersRepository.snapshot(),
    payments: world.paymentsRepository.snapshot(),
    deliverables: world.deliverablesRepository.snapshot(),
    revisions: world.revisionsRepository.snapshot(),
    scheduler: world.scheduler.snapshot(),
    conversations: world.conversations.snapshot(),
  };
}

export function makeRevisionWithStatus(
  orderId: string,
  status: "submitted" | "confirmed" | "fulfilled" | "withdrawn",
  overrides: Record<string, any> = {},
) {
  const base = makeRevisionRequest(orderId, overrides);
  if (status === "submitted") return { ...base, status };
  if (status === "confirmed") {
    const confirmedAt = overrides.confirmedAt ?? NOW;
    return {
      ...base,
      status,
      chargeKind: overrides.chargeKind ?? "free",
      confirmedAt,
      turnaroundDeadlineAt:
        overrides.turnaroundDeadlineAt ??
        new Date(new Date(confirmedAt).getTime() + TURNAROUND_MS),
    };
  }
  if (status === "fulfilled") {
    const confirmedAt = overrides.confirmedAt ?? NOW;
    return {
      ...base,
      status,
      chargeKind: overrides.chargeKind ?? "free",
      confirmedAt,
      turnaroundDeadlineAt:
        overrides.turnaroundDeadlineAt ??
        new Date(new Date(confirmedAt).getTime() + TURNAROUND_MS),
      fulfilledAt: overrides.fulfilledAt ?? LATER,
    };
  }
  return { ...base, status, withdrawnAt: overrides.withdrawnAt ?? LATER };
}

let paymentUpdateCounter = 0;

export async function settleRevisionFee(
  world: DashboardWorld,
  invoice: { payload: string },
  overrides: Record<string, any> = {},
) {
  paymentUpdateCounter += 1;
  const chargeId =
    overrides.chargeId ?? `tg-confirm-fee-${paymentUpdateCounter}`;
  return world.operations.handleUpdate({
    updateId: overrides.updateId ?? paymentUpdateCounter,
    kind: "successful_payment",
    chatId: overrides.chatId ?? CUSTOMER_CHAT,
    userId: overrides.userId ?? CUSTOMER_USER,
    currency: overrides.currency ?? "XTR",
    totalAmount: overrides.totalAmount ?? 100,
    invoicePayload: invoice.payload,
    telegramPaymentChargeId: chargeId,
    providerPaymentChargeId:
      overrides.providerChargeId ?? `provider-${chargeId}`,
  } as any);
}

export function expectPersianText(value: string) {
  if (!/[\u0600-\u06FF]/.test(value)) {
    throw new Error(`expected Persian text, got: ${value}`);
  }
}

export function jalali(date: Date): string {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function headerLocation(response: any): string | undefined {
  return header(response, "location");
}
