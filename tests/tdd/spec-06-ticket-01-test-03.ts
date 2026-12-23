import { describe, expect, it } from "vitest";
import {
  CUSTOMER_USER,
  NOW,
  addInvoiceToWorld,
  bindOrderCustomer,
  createDashboardWorld,
  makeInvoice,
  makeStateOrder,
  paymentAnomalyRecords,
  paymentReadModel,
  successfulPaymentUpdate,
} from "./spec-06-ticket-01-harness";

function completeDraft(id: string) {
  return makeStateOrder("draft", {
    id,
    university: "دانشگاه تهران",
    degree: "professional_doctorate",
    major: "medicine",
    title: `عنوان سفارش ${id}`,
    rush: false,
    totalStars: 800,
    depositStars: 400,
    finalPaymentStars: 400,
  });
}

describe("spec-06-ticket-01 successful-payment observations and read-model visibility", () => {
  it("is idempotent by Telegram payment charge id and exposes the applied Deposit through the read model", async () => {
    const order = completeDraft("order-observation-duplicate");
    const world = createDashboardWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    const invoice = await addInvoiceToWorld(
      world,
      makeInvoice(order.id, {
        id: "invoice-observation-duplicate",
        amountStars: 400,
      }),
    );

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: 400,
        telegramPaymentChargeId: "tg-observation-duplicate",
        providerPaymentChargeId: "provider-observation-duplicate",
      }),
    );
    const afterFirst = await world.payments.listForOrder(order.id);
    expect(afterFirst).toHaveLength(1);
    expect(afterFirst[0]).toMatchObject({
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-observation-duplicate",
      providerPaymentChargeId: "provider-observation-duplicate",
      telegramUserId: CUSTOMER_USER,
      paidAt: NOW,
      appliedAt: NOW,
      refundedAt: null,
      createdAt: NOW,
    });
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_acceptance");

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: 999,
        telegramPaymentChargeId: "tg-observation-duplicate",
        providerPaymentChargeId: "provider-should-not-replace",
      }),
    );

    const afterSecond = await world.payments.listForOrder(order.id);
    expect(afterSecond).toEqual(afterFirst);
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_acceptance");
    expect(paymentAnomalyRecords(world)).toHaveLength(0);
    expect(paymentReadModel(afterSecond[0])).toMatchObject({
      purposeLabel: "پیش‌پرداخت",
      status: "applied",
      needsAttention: false,
    });
  });

  it("records a late state-changed transfer unattached, logs an anomaly, and flags it for attention", async () => {
    const order = makeStateOrder("awaiting_acceptance", {
      id: "order-observation-late",
      university: "دانشگاه تهران",
      degree: "professional_doctorate",
      major: "medicine",
      title: "عنوان سفارش دیررس",
      rush: false,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    const world = createDashboardWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    const invoice = await addInvoiceToWorld(
      world,
      makeInvoice(order.id, {
        id: "invoice-observation-late",
        amountStars: 400,
      }),
    );

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: 400,
        telegramPaymentChargeId: "tg-observation-late",
        providerPaymentChargeId: "provider-observation-late",
      }),
    );

    const payments = await world.payments.listForOrder(order.id);
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      telegramPaymentChargeId: "tg-observation-late",
      appliedAt: null,
      refundedAt: null,
      paidAt: NOW,
      createdAt: NOW,
    });
    expect(
      await world.payments.findApplied({ orderId: order.id, purpose: "deposit" }),
    ).toBeNull();
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_acceptance");
    expect(paymentAnomalyRecords(world).length).toBeGreaterThan(0);
    expect(paymentReadModel(payments[0])).toMatchObject({
      purposeLabel: "پیش‌پرداخت",
      status: "unattached",
      needsAttention: true,
    });
  });

  it("records amount and currency mismatches unattached with the observed amount, logs anomalies, and flags them for attention", async () => {
    const cases = [
      {
        key: "amount",
        totalAmount: 399,
        currency: "XTR",
        recordedAmount: 399,
      },
      {
        key: "currency",
        totalAmount: 400,
        currency: "USD",
        recordedAmount: 400,
      },
    ] as const;

    for (const testCase of cases) {
      const order = makeStateOrder("awaiting_final_payment", {
        id: `order-observation-mismatch-${testCase.key}`,
        university: "دانشگاه تهران",
        degree: "professional_doctorate",
        major: "medicine",
        title: `عنوان سفارش مغایرت ${testCase.key}`,
        rush: false,
        totalStars: 800,
        depositStars: 400,
        finalPaymentStars: 400,
      });
      const world = createDashboardWorld({ initialNow: NOW, orders: [order] });
      bindOrderCustomer(world, order);
      const invoice = await addInvoiceToWorld(
        world,
        makeInvoice(order.id, {
          id: `invoice-observation-mismatch-${testCase.key}`,
          purpose: "final_payment",
          amountStars: 400,
        }),
      );

      await world.operations.handleUpdate(
        successfulPaymentUpdate({
          invoicePayload: invoice.payload,
          totalAmount: testCase.totalAmount,
          currency: testCase.currency,
          telegramPaymentChargeId: `tg-observation-mismatch-${testCase.key}`,
          providerPaymentChargeId: `provider-observation-mismatch-${testCase.key}`,
        }),
      );

      const payments = await world.payments.listForOrder(order.id);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        orderId: order.id,
        purpose: "final_payment",
        amountStars: testCase.recordedAmount,
        telegramPaymentChargeId: `tg-observation-mismatch-${testCase.key}`,
        appliedAt: null,
        refundedAt: null,
        paidAt: NOW,
      });
      expect(
        await world.payments.findApplied({
          orderId: order.id,
          purpose: "final_payment",
        }),
      ).toBeNull();
      expect((await world.orders.get(order.id))?.state).toBe(
        "awaiting_final_payment",
      );
      expect(paymentAnomalyRecords(world).length).toBeGreaterThan(0);
      expect(paymentReadModel(payments[0])).toMatchObject({
        purposeLabel: "تسویه",
        status: "unattached",
        needsAttention: true,
      });
    }
  });

  it("logs and ignores a payload matching no invoice without creating a Payment row", async () => {
    const order = makeStateOrder("in_progress", {
      id: "order-observation-unknown",
      title: "سفارش بدون فاکتور",
    });
    const world = createDashboardWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    const before = world.paymentsRepository.snapshot();

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: "os:invoice:does-not-exist",
        totalAmount: 400,
        telegramPaymentChargeId: "tg-observation-unknown",
        providerPaymentChargeId: "provider-observation-unknown",
      }),
    );

    expect(world.paymentsRepository.snapshot()).toEqual(before);
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
    expect((await world.orders.get(order.id))?.state).toBe("in_progress");
    const anomalies = paymentAnomalyRecords(world);
    expect(anomalies.length).toBeGreaterThan(0);
    expect(JSON.stringify(anomalies.map((record: any) => record.args))).toContain(
      "os:invoice:does-not-exist",
    );
  });
});
