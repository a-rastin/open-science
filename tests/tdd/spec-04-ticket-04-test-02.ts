import { afterEach, describe, expect, it } from "vitest";
import {
  CUSTOMER_USER,
  LATER,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  makeFinalPayment,
  makeInvoice,
  makeStateOrder,
  seedDeliverable,
  stateSnapshot,
  successfulPaymentUpdate,
} from "./spec-04-ticket-04-harness";

afterEach(cleanupCreatedTempDirs);

function scenario(id: string, customerPhone = "+989120005001") {
  const order = makeStateOrder("awaiting_final_payment", {
    id,
    customerPhone,
  });
  const invoice = makeInvoice(order.id, {
    id: `invoice-${id}-final`,
    amountStars: order.finalPaymentStars,
    payload: `os:invoice:invoice-${id}-final`,
  });
  return { order, invoice };
}

describe("spec-04-ticket-04 Final Payment settlement and dedupe", () => {
  it("records and applies a matching Final Payment, moves the Order to Delivered, marks the latest Deliverable delivered, and enqueues delivery", async () => {
    const { order, invoice } = scenario("order-final-settle");
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);
    await seedDeliverable(world, order.id, 2);

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        currency: "XTR",
        telegramPaymentChargeId: "tg-final-settle",
        providerPaymentChargeId: "provider-final-settle",
      }),
    );

    const payments = await world.payments.listForOrder(order.id);
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({
      id: expect.any(String),
      orderId: order.id,
      revisionRequestId: null,
      purpose: "final_payment",
      amountStars: invoice.amountStars,
      telegramPaymentChargeId: "tg-final-settle",
      providerPaymentChargeId: "provider-final-settle",
      telegramUserId: CUSTOMER_USER,
      paidAt: NOW,
      appliedAt: NOW,
      refundedAt: null,
      createdAt: NOW,
    });

    expect(await world.orders.get(order.id)).toEqual({
      ...order,
      state: "delivered",
      updatedAt: NOW,
    });

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.find((version: any) => version.version === 1)?.deliveredAt).toBeNull();
    expect(versions.find((version: any) => version.version === 2)?.deliveredAt).toEqual(NOW);
    expect(await world.deliverables.firstDeliveredAt(order.id)).toEqual(NOW);
    expect(await world.deliverables.currentVersion(order.id)).toMatchObject({
      version: 2,
      deliveredAt: NOW,
    });

    const jobs = world.scheduler.jobs.filter((job: any) =>
      String(job.dedupeKey).startsWith(`deliver:${order.id}:`),
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "telegram.send_document",
      dedupeKey: `deliver:${order.id}:2`,
    });
    expect(new Date(jobs[0].runAt).getTime()).toBe(NOW.getTime());
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
  });

  it("is idempotent by Telegram payment charge id: a repeated observation returns the existing Payment and changes nothing", async () => {
    const { order, invoice } = scenario("order-final-dedupe");
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);
    const update = successfulPaymentUpdate({
      invoicePayload: invoice.payload,
      totalAmount: invoice.amountStars,
      currency: "XTR",
      telegramPaymentChargeId: "tg-final-dedupe",
      providerPaymentChargeId: "provider-final-dedupe",
    });

    await world.operations.handleUpdate(update);

    const paymentsAfterFirst = await world.payments.listForOrder(order.id);
    expect(paymentsAfterFirst).toHaveLength(1);
    const beforeReplay = stateSnapshot(world);
    const documentsBefore = structuredClone(world.gateway.documents);
    const loggerCountBefore = world.logger.records.length;

    world.clock.set(LATER);
    await world.operations.handleUpdate({
      ...update,
      updateId: 2,
    });

    expect(await world.payments.listForOrder(order.id)).toEqual(paymentsAfterFirst);
    expect(stateSnapshot(world)).toEqual(beforeReplay);
    expect(world.gateway.documents).toEqual(documentsBefore);
    expect(world.logger.records.length).toBe(loggerCountBefore);
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(1);
  });

  it("frees the Customer's Active Order slot after moving the Order to Delivered", async () => {
    const customerPhone = "+989120005002";
    const { order, invoice } = scenario("order-final-slot", customerPhone);
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);

    expect((await world.orders.findActiveForCustomer(customerPhone))?.id).toBe(order.id);
    await expect(world.orders.createDraft(customerPhone)).rejects.toMatchObject({
      code: "ORDER_ACTIVE_EXISTS",
    });

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        telegramPaymentChargeId: "tg-final-slot",
      }),
    );

    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(await world.orders.findActiveForCustomer(customerPhone)).toBeNull();
    const draft = await world.orders.createDraft(customerPhone);
    expect(draft.state).toBe("draft");
    expect((await world.orders.findActiveForCustomer(customerPhone))?.id).toBe(draft.id);
  });

  it("settles a new Final Payment when an earlier applied Final Payment for the Order was refunded", async () => {
    const { order, invoice } = scenario("order-final-after-refund");
    const refunded = makeFinalPayment({
      id: "final-refunded-payment",
      orderId: order.id,
      amountStars: order.finalPaymentStars,
      telegramPaymentChargeId: "tg-final-refunded",
      appliedAt: READY_TIME,
      refundedAt: READY_TIME,
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
      payments: [refunded],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);

    await world.operations.handleUpdate(
      successfulPaymentUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        telegramPaymentChargeId: "tg-final-replacement",
      }),
    );

    const payments = await world.payments.listForOrder(order.id);
    expect(payments).toHaveLength(2);
    expect(payments.find((payment: any) => payment.id === refunded.id)).toEqual(refunded);
    expect(
      payments.find(
        (payment: any) => payment.telegramPaymentChargeId === "tg-final-replacement",
      ),
    ).toMatchObject({ appliedAt: NOW, refundedAt: null });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(1);
  });
});
