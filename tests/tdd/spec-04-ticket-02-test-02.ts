import { afterEach, describe, expect, it } from "vitest";
import {
  DomainError,
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  invoicesForOrder,
  makeStateOrder,
  readyNoticeJobs,
  readyNoticeMessages,
  uploadOrderDeliverable,
} from "./spec-04-ticket-02-harness";

afterEach(cleanupCreatedTempDirs);

async function expectAtomicRollback(
  world: ReturnType<typeof createWorld>,
  order: any,
) {
  expect(world.deliverablesRepository.all()).toEqual([]);
  expect(invoicesForOrder(world, order.id)).toEqual([]);
  expect(world.scheduler.snapshot()).toEqual([]);
  expect(readyNoticeMessages(world)).toEqual([]);
  expect(world.gateway.messages).toEqual([]);
  expect(await world.orders.get(order.id)).toEqual(order);
}

describe("spec-04-ticket-02 first upload transaction atomicity", () => {
  it("rolls back version, Order transition, Final Payment invoice, and ready notice job when scheduling the notice fails", async () => {
    const order = makeStateOrder("in_progress", {
      id: "tx-rollback-schedule",
      customerPhone: "+989120002001",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    const ordersBefore = world.ordersRepository.snapshot();
    const paymentsBefore = world.paymentsRepository.snapshot();
    world.scheduler.failNextSchedule = true;

    await expect(uploadOrderDeliverable(world, order.id)).rejects.toBeInstanceOf(Error);

    await expectAtomicRollback(world, order);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
  });

  it("keeps committed readiness and durable Final Payment work when recording the invoice fails after commit, then recovers on retry", async () => {
    const order = makeStateOrder("in_progress", {
      id: "tx-rollback-invoice-insert",
      customerPhone: "+989120002002",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    world.paymentsRepository.failNextInvoiceInsert = true;

    await expect(uploadOrderDeliverable(world, order.id)).rejects.toBeInstanceOf(Error);

    expect(world.deliverablesRepository.all()).toHaveLength(1);
    expect(invoicesForOrder(world, order.id)).toEqual([]);
    expect(readyNoticeMessages(world)).toEqual([]);
    expect(await world.orders.get(order.id)).toMatchObject({
      id: order.id,
      state: "awaiting_final_payment",
      readyAt: NOW,
    });
    const job = world.scheduler.jobs.find(
      (candidate: any) =>
        candidate.dedupeKey === `invoice:final_payment:${order.id}:ensure`,
    );
    expect(job).toMatchObject({ kind: "invoice.ensure", status: "pending" });

    await world.scheduler.runDue(NOW, async (candidate: any) => {
      await world.operations.handleJob(candidate);
    });
    await world.scheduler.runDue(NOW, async (candidate: any) => {
      await world.operations.handleJob(candidate);
    });

    expect(invoicesForOrder(world, order.id)).toHaveLength(1);
    expect(readyNoticeMessages(world)).toHaveLength(1);
  });

  it("keeps committed readiness and durable Final Payment work when createInvoiceLink fails after commit, then recovers on retry", async () => {
    const order = makeStateOrder("in_progress", {
      id: "tx-rollback-invoice-link",
      customerPhone: "+989120002003",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    world.gateway.createInvoiceLinkError = new Error("Telegram invoice unavailable");

    await expect(uploadOrderDeliverable(world, order.id)).rejects.toBeInstanceOf(Error);

    expect(world.deliverablesRepository.all()).toHaveLength(1);
    expect(invoicesForOrder(world, order.id)).toEqual([]);
    expect(readyNoticeMessages(world)).toEqual([]);
    expect(await world.orders.get(order.id)).toMatchObject({
      id: order.id,
      state: "awaiting_final_payment",
      readyAt: NOW,
    });
    expect(world.gateway.createInvoiceLinkAttempts).toBeGreaterThanOrEqual(1);
    const job = world.scheduler.jobs.find(
      (candidate: any) =>
        candidate.dedupeKey === `invoice:final_payment:${order.id}:ensure`,
    );
    expect(job).toMatchObject({ kind: "invoice.ensure", status: "pending" });

    world.gateway.createInvoiceLinkError = null;
    await world.scheduler.runDue(NOW, async (candidate: any) => {
      await world.operations.handleJob(candidate);
    });
    await world.scheduler.runDue(NOW, async (candidate: any) => {
      await world.operations.handleJob(candidate);
    });

    expect(invoicesForOrder(world, order.id)).toHaveLength(1);
    expect(readyNoticeMessages(world)).toHaveLength(1);
  });

  it("rolls back the Final Payment invoice and ready notice job when the guarded Order transition fails", async () => {
    const order = makeStateOrder("in_progress", {
      id: "tx-rollback-order-guard",
      customerPhone: "+989120002004",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    const ordersBefore = world.ordersRepository.snapshot();
    world.ordersRepository.failNextUpdateWith = new DomainError(
      "INVALID_STATE_TRANSITION",
      "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
    );

    await expect(uploadOrderDeliverable(world, order.id)).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
    });

    await expectAtomicRollback(world, order);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);

    await uploadOrderDeliverable(world, order.id);

    expect(world.deliverablesRepository.all()).toHaveLength(1);
    expect(world.deliverablesRepository.all()[0].version).toBe(1);
    expect(invoicesForOrder(world, order.id)).toHaveLength(1);
    expect(readyNoticeJobs(world, order.id)).toHaveLength(1);
    expect(await world.orders.get(order.id)).toMatchObject({
      id: order.id,
      state: "awaiting_final_payment",
    });
  });
});
