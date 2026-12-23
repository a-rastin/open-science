import { afterEach, describe, expect, it } from "vitest";
import {
  CUSTOMER_USER,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  hasPaymentAnomaly,
  makeFinalPayment,
  makeInvoice,
  makeStateOrder,
  seedDeliverable,
  stateSnapshot,
  successfulPaymentUpdate,
} from "./spec-04-ticket-04-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-04 Final Payment unattached, mismatch, and unknown observations", () => {
  const nonAwaitingStates = [
    "draft",
    "awaiting_acceptance",
    "in_progress",
    "delivered",
    "in_revision",
    "cancelled",
  ] as const;

  for (const state of nonAwaitingStates) {
    it(`records a Final Payment for an Order in ${state} unattached with no lifecycle effect and logs an anomaly`, async () => {
      const order = makeStateOrder(state, {
        id: `order-final-unattached-${state}`,
        customerPhone: "+989120007001",
      });
      const invoice = makeInvoice(order.id, {
        id: `invoice-${order.id}-final`,
        amountStars: order.finalPaymentStars,
        payload: `os:invoice:invoice-${order.id}-final`,
      });
      const world = createWorld({
        initialNow: NOW,
        orders: [order],
        invoices: [invoice],
      });
      bindOrderCustomer(world, order);
      await seedDeliverable(world, order.id, 1, {
        deliveredAt: state === "delivered" ? READY_TIME : null,
      });
      const before = stateSnapshot(world);
      const documentsBefore = structuredClone(world.gateway.documents);

      await world.operations.handleUpdate(
        successfulPaymentUpdate({
          invoicePayload: invoice.payload,
          totalAmount: invoice.amountStars,
          telegramPaymentChargeId: `tg-unattached-${state}`,
          providerPaymentChargeId: `provider-unattached-${state}`,
        }),
      );

      const payments = await world.payments.listForOrder(order.id);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        orderId: order.id,
        revisionRequestId: null,
        purpose: "final_payment",
        amountStars: invoice.amountStars,
        telegramPaymentChargeId: `tg-unattached-${state}`,
        providerPaymentChargeId: `provider-unattached-${state}`,
        telegramUserId: CUSTOMER_USER,
        paidAt: NOW,
        appliedAt: null,
        refundedAt: null,
        createdAt: NOW,
      });
      expect(
        await world.payments.findApplied({
          orderId: order.id,
          purpose: "final_payment",
        }),
      ).toBeNull();
      expect(world.ordersRepository.snapshot()).toEqual(before.orders);
      expect(world.deliverablesRepository.snapshot()).toEqual(before.deliverables);
      expect(world.scheduler.snapshot()).toEqual(before.scheduler);
      expect(world.conversations.snapshot()).toEqual(before.conversations);
      expect(world.gateway.documents).toEqual(documentsBefore);
      expect(hasPaymentAnomaly(world)).toBe(true);
    });
  }

  it("records a new Final Payment unattached when an applied unrefunded Final Payment already exists", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "order-final-already-settled",
      customerPhone: "+989120007002",
    });
    const invoice = makeInvoice(order.id, {
      id: "invoice-order-final-already-settled-final",
      amountStars: order.finalPaymentStars,
      payload: "os:invoice:invoice-order-final-already-settled-final",
    });
    const existingApplied = makeFinalPayment({
      id: "existing-applied-final",
      orderId: order.id,
      amountStars: order.finalPaymentStars,
      telegramPaymentChargeId: "tg-existing-applied-final",
      appliedAt: READY_TIME,
      refundedAt: null,
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
      payments: [existingApplied],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);
    const before = stateSnapshot(world);

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        telegramPaymentChargeId: "tg-new-after-applied",
        providerPaymentChargeId: "provider-new-after-applied",
      }),
    );

    const payments = await world.payments.listForOrder(order.id);
    expect(payments).toHaveLength(2);
    expect(
      payments.find((payment: any) => payment.id === existingApplied.id),
    ).toEqual(existingApplied);
    expect(
      payments.find(
        (payment: any) => payment.telegramPaymentChargeId === "tg-new-after-applied",
      ),
    ).toMatchObject({
      orderId: order.id,
      purpose: "final_payment",
      amountStars: invoice.amountStars,
      appliedAt: null,
      refundedAt: null,
      paidAt: NOW,
    });
    expect(world.ordersRepository.snapshot()).toEqual(before.orders);
    expect(world.deliverablesRepository.snapshot()).toEqual(before.deliverables);
    expect(world.scheduler.snapshot()).toEqual(before.scheduler);
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
    expect(hasPaymentAnomaly(world)).toBe(true);
  });

  it("records mismatched amount and currency observations unattached with the observed amount, no lifecycle effect, and an anomaly", async () => {
    const cases = [
      {
        label: "amount below the invoice",
        totalAmount: 399,
        currency: "XTR",
        recordedAmount: 399,
      },
      {
        label: "amount above the invoice",
        totalAmount: 401,
        currency: "XTR",
        recordedAmount: 401,
      },
      {
        label: "a non-XTR currency",
        totalAmount: 400,
        currency: "USD",
        recordedAmount: 400,
      },
      {
        label: "a lowercase currency code",
        totalAmount: 400,
        currency: "xtr",
        recordedAmount: 400,
      },
    ] as const;

    for (const testCase of cases) {
      const order = makeStateOrder("awaiting_final_payment", {
        id: `order-final-mismatch-${testCase.label.replace(/\s+/g, "-")}`,
        customerPhone: "+989120007003",
      });
      const invoice = makeInvoice(order.id, {
        id: `invoice-${order.id}-final`,
        amountStars: order.finalPaymentStars,
        payload: `os:invoice:invoice-${order.id}-final`,
      });
      const world = createWorld({
        initialNow: NOW,
        orders: [order],
        invoices: [invoice],
      });
      bindOrderCustomer(world, order);
      await seedDeliverable(world, order.id, 1);
      const before = stateSnapshot(world);
      const documentsBefore = structuredClone(world.gateway.documents);
      const chargeId = `tg-mismatch-${testCase.label.replace(/\s+/g, "-")}`;

      await world.operations.handleUpdate(
        successfulPaymentUpdate({
          invoicePayload: invoice.payload,
          totalAmount: testCase.totalAmount,
          currency: testCase.currency,
          telegramPaymentChargeId: chargeId,
          providerPaymentChargeId: `provider-${chargeId}`,
        }),
      );

      const payments = await world.payments.listForOrder(order.id);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        orderId: order.id,
        purpose: "final_payment",
        amountStars: testCase.recordedAmount,
        telegramPaymentChargeId: chargeId,
        telegramUserId: CUSTOMER_USER,
        paidAt: NOW,
        appliedAt: null,
        refundedAt: null,
      });
      expect(
        await world.payments.findApplied({
          orderId: order.id,
          purpose: "final_payment",
        }),
      ).toBeNull();
      expect(world.ordersRepository.snapshot()).toEqual(before.orders);
      expect(world.deliverablesRepository.snapshot()).toEqual(before.deliverables);
      expect(world.scheduler.snapshot()).toEqual(before.scheduler);
      expect(world.gateway.documents).toEqual(documentsBefore);
      expect((await world.orders.get(order.id))?.state).toBe("awaiting_final_payment");
      expect(await world.deliverables.firstDeliveredAt(order.id)).toBeNull();
      expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
      expect(hasPaymentAnomaly(world)).toBe(true);
    }
  });

  it("logs and ignores an observation whose payload matches no invoice", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "order-final-unknown-payload",
      customerPhone: "+989120007004",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);
    const before = stateSnapshot(world);
    const documentsBefore = structuredClone(world.gateway.documents);

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: "os:invoice:does-not-exist",
        totalAmount: order.finalPaymentStars,
        telegramPaymentChargeId: "tg-unknown-payload-charge",
      }),
    );

    expect(stateSnapshot(world)).toEqual(before);
    expect(world.gateway.documents).toEqual(documentsBefore);
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
    expect(hasPaymentAnomaly(world)).toBe(true);
    const anomaly = world.logger.records.find((record) =>
      record.args.some(
        (arg) =>
          arg !== null &&
          typeof arg === "object" &&
          (arg as any).event === "payment_anomaly",
      ),
    );
    expect(anomaly).toBeDefined();
    expect(JSON.stringify(anomaly!.args)).toContain("os:invoice:does-not-exist");
  });
});
