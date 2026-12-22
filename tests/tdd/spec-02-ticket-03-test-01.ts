import { describe, expect, it } from "vitest";
import { createPayments } from "../../src/modules/payments/index";

const FIXED_NOW = new Date("2026-05-03T09:00:00.000Z");
const APPLIED_NOW = new Date("2026-05-03T09:05:00.000Z");

class FakePaymentsRepository {
  invoices = new Map<string, any>();
  payments = new Map<string, any>();

  async insertInvoice(invoice: any) {
    for (const existing of this.invoices.values()) {
      if (
        existing.purpose === invoice.purpose &&
        existing.orderId === invoice.orderId &&
        existing.revisionRequestId === invoice.revisionRequestId
      ) {
        throw new Error("one invoice per target and purpose");
      }
    }
    for (const existing of this.invoices.values()) {
      if (existing.payload === invoice.payload) {
        throw new Error("invoice payload must be unique");
      }
    }
    this.invoices.set(invoice.id, structuredClone(invoice));
  }

  async getInvoiceForTarget(target: any) {
    for (const invoice of this.invoices.values()) {
      if (
        invoice.purpose === target.purpose &&
        invoice.orderId === (target.orderId ?? null) &&
        invoice.revisionRequestId === (target.revisionRequestId ?? null)
      ) {
        return structuredClone(invoice);
      }
    }
    return null;
  }

  async findInvoiceByPayload(payload: string) {
    for (const invoice of this.invoices.values()) {
      if (invoice.payload === payload) return structuredClone(invoice);
    }
    return null;
  }

  private assertAppliedUniqueness(payment: any) {
    if (
      payment.appliedAt !== null &&
      payment.refundedAt === null &&
      (payment.purpose === "deposit" || payment.purpose === "final_payment")
    ) {
      for (const existing of this.payments.values()) {
        if (
          existing.id !== payment.id &&
          existing.orderId === payment.orderId &&
          existing.purpose === payment.purpose &&
          existing.appliedAt !== null &&
          existing.refundedAt === null
        ) {
          throw new Error("applied unrefunded Payments are unique per Order and purpose");
        }
      }
    }
  }

  async insertPayment(payment: any) {
    if (!Number.isInteger(payment.amountStars) || payment.amountStars <= 0) {
      throw new Error("Payment amount must be a positive whole number of Stars");
    }
    for (const existing of this.payments.values()) {
      if (existing.telegramPaymentChargeId === payment.telegramPaymentChargeId) {
        throw new Error("telegramPaymentChargeId must be unique");
      }
    }
    this.assertAppliedUniqueness(payment);
    this.payments.set(payment.id, structuredClone(payment));
  }

  async updatePayment(payment: any) {
    if (!this.payments.has(payment.id)) throw new Error("Payment not found");
    if (!Number.isInteger(payment.amountStars) || payment.amountStars <= 0) {
      throw new Error("Payment amount must be a positive whole number of Stars");
    }
    for (const existing of this.payments.values()) {
      if (
        existing.id !== payment.id &&
        existing.telegramPaymentChargeId === payment.telegramPaymentChargeId
      ) {
        throw new Error("telegramPaymentChargeId must be unique");
      }
    }
    this.assertAppliedUniqueness(payment);
    this.payments.set(payment.id, structuredClone(payment));
  }

  async getPaymentById(paymentId: string) {
    const payment = this.payments.get(paymentId);
    return payment ? structuredClone(payment) : null;
  }

  async findPaymentByChargeId(chargeId: string) {
    for (const payment of this.payments.values()) {
      if (payment.telegramPaymentChargeId === chargeId) return structuredClone(payment);
    }
    return null;
  }

  async listPaymentsByOrder(orderId: string) {
    return [...this.payments.values()]
      .filter((payment) => payment.orderId === orderId)
      .map((payment) => structuredClone(payment));
  }

  async findApplied(target: any) {
    for (const payment of this.payments.values()) {
      if (
        payment.appliedAt !== null &&
        payment.refundedAt === null &&
        payment.purpose === target.purpose &&
        payment.orderId === (target.orderId ?? null) &&
        payment.revisionRequestId === (target.revisionRequestId ?? null)
      ) {
        return structuredClone(payment);
      }
    }
    return null;
  }

  seedPayment({
    id,
    orderId,
    purpose = "deposit",
    amountStars = 475,
    telegramPaymentChargeId = `charge-${id}`,
    providerPaymentChargeId = `provider-${id}`,
    telegramUserId = "telegram-user-1",
    appliedAt = null,
    refundedAt = null,
  }: any) {
    this.payments.set(id, {
      id,
      orderId,
      revisionRequestId: null,
      purpose,
      amountStars,
      telegramPaymentChargeId,
      providerPaymentChargeId,
      telegramUserId,
      paidAt: FIXED_NOW,
      appliedAt,
      refundedAt,
      createdAt: FIXED_NOW,
    });
  }
}

function setup() {
  const repository = new FakePaymentsRepository();
  let now = FIXED_NOW;
  const clock = { now: () => now };
  const payments = createPayments({ repository, clock });
  return {
    repository,
    payments,
    setNow: (value: Date) => {
      now = value;
    },
  };
}

function observation(overrides: Record<string, any> = {}) {
  return {
    id: "payment-1",
    orderId: "order-1",
    revisionRequestId: null,
    purpose: "deposit" as const,
    amountStars: 475,
    telegramPaymentChargeId: "charge-1",
    providerPaymentChargeId: "provider-1",
    telegramUserId: "telegram-user-1",
    paidAt: FIXED_NOW,
    ...overrides,
  };
}

describe("spec-02-ticket-03 Payments successful payment records", () => {
  it("records a new Payment with purpose, amount, Telegram identifiers, and paid time, initially unattached", async () => {
    const { payments } = setup();

    const result = await payments.recordSuccessfulPayment(observation());

    expect(result.isNew).toBe(true);
    expect(result.payment).toMatchObject({
      id: "payment-1",
      orderId: "order-1",
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 475,
      telegramPaymentChargeId: "charge-1",
      providerPaymentChargeId: "provider-1",
      telegramUserId: "telegram-user-1",
      paidAt: FIXED_NOW,
      appliedAt: null,
      refundedAt: null,
      createdAt: FIXED_NOW,
    });
    expect(await payments.listForOrder("order-1")).toEqual([result.payment]);
    expect(await payments.findApplied({ orderId: "order-1", purpose: "deposit" })).toBeNull();
  });

  it("returns the existing Payment for a repeated Telegram charge id and changes nothing", async () => {
    const { payments, setNow } = setup();
    const first = await payments.recordSuccessfulPayment(observation());
    setNow(APPLIED_NOW);

    const second = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-should-not-be-created",
        amountStars: 999,
        providerPaymentChargeId: "provider-new",
        paidAt: APPLIED_NOW,
      }),
    );

    expect(second.isNew).toBe(false);
    expect(second.payment).toEqual(first.payment);
    expect(await payments.listForOrder("order-1")).toHaveLength(1);
  });

  it("marks a recorded Payment applied with the Clock time and returns only applied unrefunded Payments from findApplied", async () => {
    const { payments, setNow } = setup();
    const recorded = await payments.recordSuccessfulPayment(observation());

    expect(await payments.findApplied({ orderId: "order-1", purpose: "deposit" })).toBeNull();

    setNow(APPLIED_NOW);
    await payments.markApplied(recorded.payment.id);

    const applied = await payments.findApplied({ orderId: "order-1", purpose: "deposit" });
    expect(applied).toMatchObject({
      id: recorded.payment.id,
      appliedAt: APPLIED_NOW,
      refundedAt: null,
    });
    expect(await payments.findApplied({ orderId: "other-order", purpose: "deposit" })).toBeNull();
  });

  it("enforces one applied unrefunded Payment per Order and purpose while allowing extra unattached Payments", async () => {
    const { payments } = setup();
    const first = await payments.recordSuccessfulPayment(observation());
    await payments.markApplied(first.payment.id);

    const extra = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-2",
        telegramPaymentChargeId: "charge-2",
        providerPaymentChargeId: "provider-2",
        amountStars: 400,
      }),
    );

    expect(extra.isNew).toBe(true);
    expect(extra.payment.appliedAt).toBeNull();
    await expect(payments.markApplied(extra.payment.id)).rejects.toThrow();
    expect(await payments.findApplied({ orderId: "order-1", purpose: "deposit" })).toMatchObject({
      id: first.payment.id,
    });
    const stored = await payments.listForOrder("order-1");
    expect(stored).toHaveLength(2);
    expect(stored.find((payment) => payment.id === extra.payment.id)?.appliedAt).toBeNull();
  });

  it("allows a different purpose on the same Order to be applied independently", async () => {
    const { payments } = setup();
    const deposit = await payments.recordSuccessfulPayment(observation());
    await payments.markApplied(deposit.payment.id);

    const finalPayment = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-final-1",
        purpose: "final_payment",
        amountStars: 400,
        telegramPaymentChargeId: "charge-final-1",
        providerPaymentChargeId: "provider-final-1",
      }),
    );
    await payments.markApplied(finalPayment.payment.id);

    expect(await payments.findApplied({ orderId: "order-1", purpose: "deposit" })).toMatchObject({
      id: deposit.payment.id,
    });
    expect(
      await payments.findApplied({ orderId: "order-1", purpose: "final_payment" }),
    ).toMatchObject({ id: finalPayment.payment.id });
  });

  it("allows applying a new Payment when the earlier applied Payment was refunded", async () => {
    const { payments, repository } = setup();
    repository.seedPayment({
      id: "payment-refunded",
      orderId: "order-1",
      appliedAt: FIXED_NOW,
      refundedAt: FIXED_NOW,
    });

    const fresh = await payments.recordSuccessfulPayment(
      observation({
        id: "payment-fresh",
        telegramPaymentChargeId: "charge-fresh",
        providerPaymentChargeId: "provider-fresh",
      }),
    );
    await payments.markApplied(fresh.payment.id);

    expect(await payments.findApplied({ orderId: "order-1", purpose: "deposit" })).toMatchObject({
      id: "payment-fresh",
      appliedAt: FIXED_NOW,
      refundedAt: null,
    });
    expect(await payments.listForOrder("order-1")).toHaveLength(2);
  });
});
