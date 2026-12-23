import * as paymentsModule from "../../src/modules/payments/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  FakePaymentsRepository,
} from "./spec-05-ticket-01-harness";
import {
  CONFIRM_TIME,
  FLASH_COOKIE,
  LATER,
  NOW,
  OUTSIDE_WINDOW,
  READY_TIME,
  SESSION_COOKIE,
  TURNAROUND_MS,
  VALID_ENV,
  WINDOW_END,
  authRefusal,
  bindOrderCustomer,
  confirmRevision,
  confirmRevisionPath,
  cookieValue,
  createDashboardWorld,
  createDeliveredWorld,
  deadlineJobsFor,
  expectPersianText,
  findCookie,
  getEntitlement,
  getRevisionsPage,
  getWithSession,
  header,
  headerLocation,
  jalali,
  loginViaHttp,
  loggedInWorld,
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  makeRevisionRequest,
  makeRevisionWithStatus,
  makeStateOrder,
  postConfirmRevision,
  postForm,
  reloadRequest,
  revisionFeePaymentJobs,
  seedDeliverable,
  seedRevision,
  settleRevisionFee,
  snapshotWorld,
  submitRevision,
} from "./spec-05-ticket-05-harness";

export {
  CONFIRM_TIME,
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  FLASH_COOKIE,
  FakePaymentsRepository,
  LATER,
  NOW,
  OUTSIDE_WINDOW,
  READY_TIME,
  SESSION_COOKIE,
  TURNAROUND_MS,
  VALID_ENV,
  WINDOW_END,
  authRefusal,
  bindOrderCustomer,
  confirmRevision,
  confirmRevisionPath,
  cookieValue,
  createDashboardWorld,
  createDeliveredWorld,
  deadlineJobsFor,
  expectPersianText,
  findCookie,
  getEntitlement,
  getRevisionsPage,
  getWithSession,
  header,
  headerLocation,
  jalali,
  loginViaHttp,
  loggedInWorld,
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  makeRevisionRequest,
  makeRevisionWithStatus,
  makeStateOrder,
  postConfirmRevision,
  postForm,
  reloadRequest,
  revisionFeePaymentJobs,
  seedDeliverable,
  seedRevision,
  settleRevisionFee,
  snapshotWorld,
  submitRevision,
};

export const EXPECTED_PURPOSE_LABELS = {
  deposit: "پیش‌پرداخت",
  final_payment: "تسویه",
  revision_fee: "هزینهٔ بازنگری",
} as const;

export const APPLIED_STATUS = /اعمال[\s\u200c-]*شده/;
export const UNATTACHED_STATUS = /اعمال[\s\u200c-]*نشده/;
export const REFUNDED_STATUS = /بازپرداخت[\s\u200c-]*شده/;
export const ATTENTION_FLAG = /نیازمند[\s\u200c-]*(بررسی|توجه)/;
export const PAID_FEE_STATE = /پرداخت[\s\u200c-]*شده/;
export const UNPAID_FEE_STATE = /پرداخت[\s\u200c-]*نشده|نیازمند پرداخت/;
export const REFUNDED_FEE_STATE =
  /بازپرداخت[\s\u200c-]*شده|پرداخت[\s\u200c-]*نشده|نیازمند پرداخت/;

export function paymentPurposeLabels(): Record<string, string> {
  const labels = (paymentsModule as any).PAYMENT_PURPOSE_LABELS;
  if (!labels || typeof labels !== "object") {
    throw new Error("Payments.PAYMENT_PURPOSE_LABELS is not exposed");
  }
  return labels;
}

export function paymentReadModel(payment: any): any {
  const readModel = (paymentsModule as any).paymentReadModel;
  if (typeof readModel !== "function") {
    throw new Error("Payments.paymentReadModel is not implemented");
  }
  return readModel(payment);
}

export function createPaymentsOnly() {
  const repository = new FakePaymentsRepository();
  const clock = { now: () => NOW };
  const payments = createPayments({ repository, clock });
  return { repository, payments, clock };
}

export function makePayment(overrides: Record<string, any> = {}) {
  const id = overrides.id ?? "payment-1";
  return {
    id,
    orderId: "order-1",
    revisionRequestId: null,
    purpose: "deposit",
    amountStars: 400,
    telegramPaymentChargeId: `tg-charge-${id}`,
    providerPaymentChargeId: `provider-charge-${id}`,
    telegramUserId: CUSTOMER_USER,
    paidAt: NOW,
    appliedAt: NOW,
    refundedAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

export function makeInvoice(orderId: string, overrides: Record<string, any> = {}) {
  const id = overrides.id ?? `invoice-${orderId}`;
  return {
    id,
    orderId,
    revisionRequestId: null,
    purpose: "deposit",
    amountStars: 400,
    payload: `os:invoice:${id}`,
    telegramInvoiceLink: `https://t.me/$${id}`,
    createdAt: NOW,
    ...overrides,
  };
}

export async function addInvoiceToWorld(
  world: ReturnType<typeof createDashboardWorld>,
  invoice: ReturnType<typeof makeInvoice>,
) {
  return world.payments.createInvoice({
    id: invoice.id,
    target: {
      orderId: invoice.orderId,
      purpose: invoice.purpose,
      revisionRequestId: invoice.revisionRequestId,
    },
    amountStars: invoice.amountStars,
    link: invoice.telegramInvoiceLink,
    payload: invoice.payload,
  });
}

let successfulUpdateCounter = 0;

export function successfulPaymentUpdate(input: Record<string, any> = {}) {
  successfulUpdateCounter += 1;
  const chargeId =
    input.telegramPaymentChargeId ?? `tg-charge-${successfulUpdateCounter}`;
  return {
    updateId: input.updateId ?? successfulUpdateCounter,
    kind: "successful_payment" as const,
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    telegramPaymentChargeId: chargeId,
    providerPaymentChargeId:
      input.providerPaymentChargeId ?? `provider-${chargeId}`,
  };
}

export function paymentAnomalyRecords(world: ReturnType<typeof createDashboardWorld>) {
  return world.logger.records.filter(
    (record: any) =>
      (record.level === "warn" || record.level === "error") &&
      record.args.some(
        (arg: any) =>
          arg !== null &&
          typeof arg === "object" &&
          arg.event === "payment_anomaly",
      ),
  );
}

export function listItemContaining(body: string, marker: string): string {
  const items = body
    .split("<li>")
    .slice(1)
    .map((part) => part.split("</li>")[0]);
  const item = items.find((candidate) => candidate.includes(marker));
  if (!item) {
    throw new Error(`no list item containing "${marker}"`);
  }
  return item;
}

export function paymentItem(body: string, chargeId: string): string {
  return listItemContaining(body, chargeId);
}

