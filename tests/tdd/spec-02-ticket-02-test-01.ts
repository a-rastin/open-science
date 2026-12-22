import { describe, expect, it } from "vitest";
import { createPayments } from "../../src/modules/payments/index";

const FIXED_NOW = new Date("2026-05-01T10:00:00.000Z");

class FakePaymentsRepository {
  invoices = new Map<string, any>();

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

  async findApplied() {
    return null;
  }
}

function setup() {
  const repository = new FakePaymentsRepository();
  const payments = createPayments({ repository, clock: { now: () => FIXED_NOW } });
  return { repository, payments };
}

describe("spec-02-ticket-02 Payments Deposit invoices", () => {
  it("records a Deposit invoice for an Order and reads it back by target and payload", async () => {
    const { payments } = setup();

    const invoice = await payments.createInvoice({
      id: "invoice-1",
      target: { orderId: "order-1", purpose: "deposit" },
      amountStars: 475,
      link: "https://t.me/$invoice-link-1",
      payload: "os:invoice:invoice-1",
    });

    expect(invoice).toMatchObject({
      id: "invoice-1",
      orderId: "order-1",
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 475,
      payload: "os:invoice:invoice-1",
      telegramInvoiceLink: "https://t.me/$invoice-link-1",
      createdAt: FIXED_NOW,
    });
    expect(await payments.getInvoiceForTarget({ orderId: "order-1", purpose: "deposit" })).toEqual(
      invoice,
    );
    expect(await payments.findInvoiceByPayload("os:invoice:invoice-1")).toEqual(invoice);
  });

  it("keeps at most one invoice per Order and purpose while another purpose gets its own invoice", async () => {
    const { payments } = setup();
    const target = { orderId: "order-1", purpose: "deposit" } as const;
    const deposit = await payments.createInvoice({
      id: "invoice-1",
      target,
      amountStars: 475,
      link: "https://t.me/$invoice-link-1",
      payload: "os:invoice:invoice-1",
    });

    await payments
      .createInvoice({
        id: "invoice-2",
        target,
        amountStars: 999,
        link: "https://t.me/$invoice-link-2",
        payload: "os:invoice:invoice-2",
      })
      .catch(() => undefined);

    expect(await payments.getInvoiceForTarget(target)).toEqual(deposit);
    expect(await payments.findInvoiceByPayload("os:invoice:invoice-2")).toBeNull();

    const finalPayment = await payments.createInvoice({
      id: "invoice-3",
      target: { orderId: "order-1", purpose: "final_payment" },
      amountStars: 475,
      link: "https://t.me/$invoice-link-3",
      payload: "os:invoice:invoice-3",
    });

    expect(finalPayment.purpose).toBe("final_payment");
    expect(await payments.getInvoiceForTarget(target)).toEqual(deposit);
  });

  it("returns null for an unknown payload and an unknown target", async () => {
    const { payments } = setup();

    expect(await payments.findInvoiceByPayload("os:invoice:missing")).toBeNull();
    expect(
      await payments.getInvoiceForTarget({ orderId: "missing", purpose: "deposit" }),
    ).toBeNull();
  });
});
