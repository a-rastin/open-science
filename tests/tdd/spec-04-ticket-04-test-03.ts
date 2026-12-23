import { afterEach, describe, expect, it } from "vitest";
import {
  DomainError,
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  makeInvoice,
  makeStateOrder,
  preCheckoutUpdate,
  seedDeliverable,
  stateSnapshot,
  successfulPaymentUpdate,
} from "./spec-04-ticket-04-harness";

afterEach(cleanupCreatedTempDirs);

function scenario(id: string, customerPhone = "+989120006001") {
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

describe("spec-04-ticket-04 Final Payment atomic settlement and rollback", () => {
  it("rolls back Payment, applied marker, Order transition, Deliverable release, and job when scheduling the delivery fails", async () => {
    const { order, invoice } = scenario("order-final-rollback-schedule");
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);
    world.scheduler.failNextSchedule = true;
    const before = stateSnapshot(world);
    const documentsBefore = structuredClone(world.gateway.documents);

    await expect(
      world.operations.handleUpdate(
        successfulPaymentUpdate({
          invoicePayload: invoice.payload,
          totalAmount: invoice.amountStars,
          telegramPaymentChargeId: "tg-final-rollback-schedule",
        }),
      ),
    ).rejects.toBeInstanceOf(Error);

    expect(stateSnapshot(world)).toEqual(before);
    expect(world.gateway.documents).toEqual(documentsBefore);
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_final_payment");
    expect(
      (await world.deliverables.listVersions(order.id))[0].deliveredAt,
    ).toBeNull();
    expect(await world.deliverables.firstDeliveredAt(order.id)).toBeNull();
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
  });

  it("rolls back Payment and release when the guarded Order transition fails", async () => {
    const { order, invoice } = scenario("order-final-rollback-guard");
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);
    world.ordersRepository.failNextUpdateWith = new DomainError(
      "INVALID_STATE_TRANSITION",
      "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
    );
    const before = stateSnapshot(world);

    await expect(
      world.operations.handleUpdate(
        successfulPaymentUpdate({
          invoicePayload: invoice.payload,
          totalAmount: invoice.amountStars,
          telegramPaymentChargeId: "tg-final-rollback-guard",
        }),
      ),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });

    expect(stateSnapshot(world)).toEqual(before);
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_final_payment");
    expect(
      (await world.deliverables.listVersions(order.id))[0].deliveredAt,
    ).toBeNull();
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
  });

  it("rolls back Payment, applied marker, and Order transition when marking the Deliverable delivered fails", async () => {
    const { order, invoice } = scenario("order-final-rollback-deliverable");
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);
    world.deliverablesRepository.update = async () => {
      throw new Error("simulated deliverable update failure");
    };
    const before = stateSnapshot(world);

    await expect(
      world.operations.handleUpdate(
        successfulPaymentUpdate({
          invoicePayload: invoice.payload,
          totalAmount: invoice.amountStars,
          telegramPaymentChargeId: "tg-final-rollback-deliverable",
        }),
      ),
    ).rejects.toBeInstanceOf(Error);

    expect(stateSnapshot(world)).toEqual(before);
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_final_payment");
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
  });

  it("does not release or send a Deliverable when pre-checkout only approves payment", async () => {
    const { order, invoice } = scenario("order-final-precheckout-no-release");
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1);
    const before = stateSnapshot(world);
    const documentsBefore = structuredClone(world.gateway.documents);

    await world.operations.handleUpdate(
      preCheckoutUpdate({
        invoicePayload: invoice.payload,
        totalAmount: invoice.amountStars,
        preCheckoutQueryId: "pcq-final-no-release",
      }),
    );

    expect(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
      preCheckoutQueryId: "pcq-final-no-release",
      ok: true,
    });
    expect(stateSnapshot(world)).toEqual(before);
    expect(world.gateway.documents).toEqual(documentsBefore);
    expect(await world.payments.listForOrder(order.id)).toEqual([]);
    expect(await world.deliverables.firstDeliveredAt(order.id)).toBeNull();
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);
  });
});
