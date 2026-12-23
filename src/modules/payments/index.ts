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

export interface PaymentsRepository {
  insertInvoice(invoice: Invoice): Promise<void>;
  getInvoiceForTarget(target: InvoiceTarget): Promise<Invoice | null>;
  findInvoiceByPayload(payload: string): Promise<Invoice | null>;
  insertPayment(payment: Payment): Promise<void>;
  updatePayment(payment: Payment): Promise<void>;
  getPaymentById(paymentId: string): Promise<Payment | null>;
  findPaymentByChargeId(chargeId: string): Promise<Payment | null>;
  listPaymentsByOrder(orderId: string): Promise<Payment[]>;
  findApplied(target: InvoiceTarget): Promise<Payment | null>;
}

export interface Payments {
  createInvoice(input: {
    id: string;
    target: InvoiceTarget;
    amountStars: number;
    link: string;
    payload: string;
  }): Promise<Invoice>;
  getInvoiceForTarget(target: InvoiceTarget): Promise<Invoice | null>;
  findInvoiceByPayload(payload: string): Promise<Invoice | null>;
  recordSuccessfulPayment(observation: PaymentObservation): Promise<{
    payment: Payment;
    isNew: boolean;
  }>;
  markApplied(paymentId: string): Promise<void>;
  findApplied(target: InvoiceTarget): Promise<Payment | null>;
  listForOrder(orderId: string): Promise<Payment[]>;
}

export interface PaymentsDependencies {
  repository: PaymentsRepository;
  clock: { now(): Date };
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

export function createPayments({ repository, clock }: PaymentsDependencies): Payments {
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

    getInvoiceForTarget(target) {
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
  };
}
