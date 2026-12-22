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

export interface PaymentsRepository {
  insertInvoice(invoice: Invoice): Promise<void>;
  getInvoiceForTarget(target: InvoiceTarget): Promise<Invoice | null>;
  findInvoiceByPayload(payload: string): Promise<Invoice | null>;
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
  findApplied(target: InvoiceTarget): Promise<Payment | null>;
}

export interface PaymentsDependencies {
  repository: PaymentsRepository;
  clock: { now(): Date };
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

    findApplied(target) {
      return repository.findApplied(target);
    },
  };
}
