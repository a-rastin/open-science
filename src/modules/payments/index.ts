export type InvoicePurpose = "deposit" | "final_payment" | "revision_fee";

export interface InvoiceTarget {
  orderId: string;
  purpose: InvoicePurpose;
  revisionRequestId?: string | null;
}

export interface Invoice {
  id: string;
  orderId: string;
  revisionRequestId: string | null;
  purpose: InvoicePurpose;
  amountStars: number;
  payload: string;
  telegramInvoiceLink: string;
  createdAt: Date;
}

export interface Payment {
  id: string;
  orderId: string;
  revisionRequestId: string | null;
  purpose: InvoicePurpose;
  amountStars: number;
  telegramPaymentChargeId: string;
  providerPaymentChargeId: string;
  telegramUserId: string;
  paidAt: Date;
  appliedAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
}

export interface PaymentObservation {
  id: string;
  orderId: string;
  revisionRequestId?: string | null;
  purpose: InvoicePurpose;
  amountStars: number;
  telegramPaymentChargeId: string;
  providerPaymentChargeId: string;
  telegramUserId: string;
  paidAt: Date;
}

export interface InvoiceInsertResult {
  inserted: boolean;
  invoice: Invoice;
}

export interface PaymentsRepository {
  insertInvoice(invoice: Invoice): Promise<void>;
  insertInvoiceOrGetExisting?(
    invoice: Invoice,
  ): Promise<InvoiceInsertResult>;
  getInvoiceForTarget(target: InvoiceTarget): Promise<Invoice | null>;
  findInvoiceForTargetForUpdate?(
    target: InvoiceTarget,
  ): Promise<Invoice | null>;
  findInvoiceByPayload(payload: string): Promise<Invoice | null>;
  insertPayment(payment: Payment): Promise<void>;
  updatePayment(payment: Payment): Promise<void>;
  getPaymentById(paymentId: string): Promise<Payment | null>;
  findPaymentByChargeId(chargeId: string): Promise<Payment | null>;
  listPaymentsByOrder(orderId: string): Promise<Payment[]>;
  findApplied(target: InvoiceTarget): Promise<Payment | null>;
}

export interface RefundGateway {
  refundStarPayment(input: {
    userId: string;
    telegramPaymentChargeId: string;
  }): Promise<unknown>;
}

export interface Payments {
  createInvoice(input: {
    id: string;
    target: InvoiceTarget;
    amountStars: number;
    link: string;
    payload: string;
  }): Promise<Invoice>;
  createInvoiceIfAbsent(input: {
    id: string;
    target: InvoiceTarget;
    amountStars: number;
    link: string;
    payload: string;
  }): Promise<InvoiceInsertResult>;
  getInvoiceForTarget(target: InvoiceTarget): Promise<Invoice | null>;
  getInvoiceForTargetForUpdate(
    target: InvoiceTarget,
  ): Promise<Invoice | null>;
  findInvoiceByPayload(payload: string): Promise<Invoice | null>;
  recordSuccessfulPayment(observation: PaymentObservation): Promise<{
    payment: Payment;
    isNew: boolean;
  }>;
  markApplied(paymentId: string): Promise<void>;
  findApplied(target: InvoiceTarget): Promise<Payment | null>;
  listForOrder(orderId: string): Promise<Payment[]>;
  getPaymentById(paymentId: string): Promise<Payment | null>;
  refundPayment(paymentId: string): Promise<Payment>;
}

export interface PaymentsDependencies {
  repository: PaymentsRepository;
  clock: { now(): Date };
  gateway?: RefundGateway;
}

export class PaymentRefundError extends Error {
  readonly code: string;
  readonly errorCode?: number;
  readonly retryable?: boolean;
  readonly retryAfterSeconds?: number | null;

  constructor(
    code: string,
    message: string,
    options: {
      errorCode?: number;
      retryable?: boolean;
      retryAfterSeconds?: number | null;
    } = {},
  ) {
    super(message);
    this.name = "PaymentRefundError";
    this.code = code;
    this.errorCode = options.errorCode;
    this.retryable = options.retryable;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export interface InvoiceLinkGateway {
  createInvoiceLink(input: {
    currency: string;
    prices: Array<{ label: string; amount: number }>;
    payload: string;
  }): Promise<string>;
}

export type PaymentStatus = "applied" | "unattached" | "refunded";

export const PAYMENT_PURPOSE_LABELS: Record<InvoicePurpose, string> = {
  deposit: "پیش‌پرداخت",
  final_payment: "تسویه",
  revision_fee: "هزینهٔ بازنگری",
};

export interface PaymentReadModel extends Payment {
  purposeLabel: string;
  status: PaymentStatus;
  needsAttention: boolean;
}

export function paymentReadModel(payment: Payment): PaymentReadModel {
  const status: PaymentStatus =
    payment.refundedAt !== null
      ? "refunded"
      : payment.appliedAt !== null
        ? "applied"
        : "unattached";
  return {
    ...payment,
    purposeLabel: PAYMENT_PURPOSE_LABELS[payment.purpose],
    status,
    needsAttention: status === "unattached",
  };
}

export const INVOICE_CURRENCY = "XTR";

export function invoicePayload(invoiceId: string): string {
  return `os:invoice:${invoiceId}`;
}

export async function ensureInvoice(input: {
  payments: Payments;
  gateway: InvoiceLinkGateway;
  idSource: { next(): string };
  target: InvoiceTarget;
  amountStars: number;
  label: string;
}): Promise<Invoice> {
  const existing = await input.payments.getInvoiceForTarget(input.target);
  if (existing) return existing;

  const id = input.idSource.next();
  const payload = invoicePayload(id);
  const link = await input.gateway.createInvoiceLink({
    currency: INVOICE_CURRENCY,
    prices: [{ label: input.label, amount: input.amountStars }],
    payload,
  });
  return input.payments.createInvoice({
    id,
    target: input.target,
    amountStars: input.amountStars,
    link,
    payload,
  });
}

export function createPayments({
  repository,
  clock,
  gateway,
}: PaymentsDependencies): Payments {
  const refundLocks = new Set<string>();
  return {
    async createInvoice({ id, target, amountStars, link, payload }) {
      const invoice: Invoice = {
        id,
        orderId: target.orderId,
        revisionRequestId: target.revisionRequestId ?? null,
        purpose: target.purpose,
        amountStars,
        payload,
        telegramInvoiceLink: link,
        createdAt: clock.now(),
      };
      await repository.insertInvoice(invoice);
      return invoice;
    },

    async createInvoiceIfAbsent({ id, target, amountStars, link, payload }) {
      const invoice: Invoice = {
        id,
        orderId: target.orderId,
        revisionRequestId: target.revisionRequestId ?? null,
        purpose: target.purpose,
        amountStars,
        payload,
        telegramInvoiceLink: link,
        createdAt: clock.now(),
      };
      if (typeof repository.insertInvoiceOrGetExisting === "function") {
        return repository.insertInvoiceOrGetExisting(invoice);
      }
      const existing = await repository.getInvoiceForTarget(target);
      if (existing) return { inserted: false, invoice: existing };
      await repository.insertInvoice(invoice);
      return { inserted: true, invoice };
    },

    getInvoiceForTarget(target) {
      return repository.getInvoiceForTarget(target);
    },

    getInvoiceForTargetForUpdate(target) {
      if (typeof repository.findInvoiceForTargetForUpdate === "function") {
        return repository.findInvoiceForTargetForUpdate(target);
      }
      return repository.getInvoiceForTarget(target);
    },

    findInvoiceByPayload(payload) {
      return repository.findInvoiceByPayload(payload);
    },

    async recordSuccessfulPayment(observation) {
      const existing = await repository.findPaymentByChargeId(
        observation.telegramPaymentChargeId,
      );
      if (existing) return { payment: existing, isNew: false };

      const payment: Payment = {
        id: observation.id,
        orderId: observation.orderId,
        revisionRequestId: observation.revisionRequestId ?? null,
        purpose: observation.purpose,
        amountStars: observation.amountStars,
        telegramPaymentChargeId: observation.telegramPaymentChargeId,
        providerPaymentChargeId: observation.providerPaymentChargeId,
        telegramUserId: observation.telegramUserId,
        paidAt: observation.paidAt,
        appliedAt: null,
        refundedAt: null,
        createdAt: clock.now(),
      };
      await repository.insertPayment(payment);
      return { payment, isNew: true };
    },

    async markApplied(paymentId) {
      const payment = await repository.getPaymentById(paymentId);
      if (!payment) throw new Error("Payment not found");
      await repository.updatePayment({ ...payment, appliedAt: clock.now() });
    },

    findApplied(target) {
      return repository.findApplied(target);
    },

    listForOrder(orderId) {
      return repository.listPaymentsByOrder(orderId);
    },

    getPaymentById(paymentId) {
      return repository.getPaymentById(paymentId);
    },

    async refundPayment(paymentId) {
      if (refundLocks.has(paymentId)) {
        throw new PaymentRefundError(
          "PAYMENT_REFUND_IN_PROGRESS",
          "بازپرداخت این پرداخت در حال انجام است.",
        );
      }
      refundLocks.add(paymentId);
      try {
        const payment = await repository.getPaymentById(paymentId);
        if (!payment) {
          throw new PaymentRefundError(
            "PAYMENT_NOT_FOUND",
            "پرداخت مورد نظر یافت نشد.",
          );
        }
        if (payment.refundedAt !== null) {
          throw new PaymentRefundError(
            "PAYMENT_ALREADY_REFUNDED",
            "این پرداخت قبلاً بازپرداخت شده است.",
          );
        }
        if (!gateway) {
          throw new PaymentRefundError(
            "PAYMENT_REFUND_FAILED",
            "بازپرداخت در تلگرام ناموفق بود. لطفاً دوباره تلاش کنید.",
          );
        }
        try {
          await gateway.refundStarPayment({
            userId: payment.telegramUserId,
            telegramPaymentChargeId: payment.telegramPaymentChargeId,
          });
        } catch (error) {
          const source = error as {
            errorCode?: unknown;
            retryable?: unknown;
            retryAfterSeconds?: unknown;
          };
          const options: {
            errorCode?: number;
            retryable?: boolean;
            retryAfterSeconds?: number | null;
          } = {};
          if (typeof source?.errorCode === "number") {
            options.errorCode = source.errorCode;
          }
          if (typeof source?.retryable === "boolean") {
            options.retryable = source.retryable;
          }
          if (
            typeof source?.retryAfterSeconds === "number" ||
            source?.retryAfterSeconds === null
          ) {
            options.retryAfterSeconds = source.retryAfterSeconds as number | null;
          }
          throw new PaymentRefundError(
            "PAYMENT_REFUND_FAILED",
            "بازپرداخت در تلگرام ناموفق بود. لطفاً دوباره تلاش کنید.",
            options,
          );
        }
        const refunded = { ...payment, refundedAt: clock.now() };
        await repository.updatePayment(refunded);
        return refunded;
      } finally {
        refundLocks.delete(paymentId);
      }
    },
  };
}
