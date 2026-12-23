import { describe, expect, it } from "vitest";
import {
  CHAT,
  CUSTOMER_PHONE,
  NOW,
  cancelOrderAsManager,
  createWorld,
  makePayment,
  makeStateOrder,
} from "./spec-03-ticket-05-harness";

describe("spec-03-ticket-05 Manager cancellation operation", () => {
  it("cancels a Draft in one transaction, records cancelledAt, frees the slot, and clears the chat draft reference", async () => {
    const draft = makeStateOrder("draft", { id: "manager-cancel-draft" });
    const world = createWorld({ initialNow: NOW, orders: [draft] });
    await world.conversations.save({
      chatId: CHAT,
      step: "quote",
      draftOrderId: draft.id,
    });
    await world.conversations.save({
      chatId: "other-chat",
      step: "title",
      draftOrderId: "other-draft",
    });

    const cancelled = await cancelOrderAsManager(world, draft.id);

    expect(cancelled).toMatchObject({
      id: draft.id,
      state: "cancelled",
      cancelledAt: NOW,
      updatedAt: NOW,
    });
    expect(await world.orders.get(draft.id)).toEqual(cancelled);
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
    expect((await world.conversations.get(CHAT))?.draftOrderId ?? null).toBeNull();
    expect((await world.conversations.get("other-chat"))?.draftOrderId).toBe(
      "other-draft",
    );

    const nextDraft = await world.orders.createDraft(CUSTOMER_PHONE);
    expect(nextDraft.state).toBe("draft");
    expect(nextDraft.id).not.toBe(draft.id);
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toMatchObject({
      id: nextDraft.id,
    });
  });

  it("cancels an In Progress Order with an applied Deposit without mutating Payments or refunding", async () => {
    const order = makeStateOrder("in_progress", { id: "manager-cancel-progress" });
    const payment = makePayment({
      id: "payment-progress-deposit",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
      appliedAt: new Date("2026-06-02T09:00:00.000Z"),
      refundedAt: null,
    });
    const invoice = {
      id: "invoice-progress-final",
      orderId: order.id,
      revisionRequestId: null,
      purpose: "final_payment",
      amountStars: 400,
      payload: "os:invoice:invoice-progress-final",
      telegramInvoiceLink: "https://t.me/$invoice-progress-final",
      createdAt: NOW,
    };
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
      invoices: [invoice],
    });
    const paymentsBefore = world.paymentsRepository.snapshot();

    const cancelled = await cancelOrderAsManager(world, order.id);

    expect(cancelled).toMatchObject({
      id: order.id,
      state: "cancelled",
      cancelledAt: NOW,
      updatedAt: NOW,
    });
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(world.gateway.refundCalls).toEqual([]);
    const recorded = await world.payments.listForOrder(order.id);
    expect(recorded).toEqual([payment]);
    expect(recorded[0]).toMatchObject({ appliedAt: payment.appliedAt, refundedAt: null });
    expect(await world.payments.getInvoiceForTarget({ orderId: order.id, purpose: "final_payment" })).toEqual(invoice);
  });

  it("rolls back the Order cancellation when clearing the conversation draft reference fails", async () => {
    const draft = makeStateOrder("draft", { id: "manager-cancel-rollback" });
    const world = createWorld({ initialNow: NOW, orders: [draft] });
    await world.conversations.save({
      chatId: CHAT,
      step: "quote",
      draftOrderId: draft.id,
    });
    const ordersBefore = world.ordersRepository.snapshot();
    const conversationsBefore = world.conversations.snapshot();
    world.conversations.failNextClear = true;

    await expect(cancelOrderAsManager(world, draft.id)).rejects.toThrow(
      "simulated conversation clear failure",
    );

    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.conversations.snapshot()).toEqual(conversationsBefore);
    expect((await world.orders.get(draft.id))?.state).toBe("draft");
    expect((await world.orders.get(draft.id))?.cancelledAt).toBeNull();
  });

  it("leaves everything unchanged when Manager cancellation is rejected for a non-cancellable state", async () => {
    const delivered = makeStateOrder("delivered", {
      id: "manager-cancel-delivered",
    });
    const world = createWorld({ initialNow: NOW, orders: [delivered] });
    await world.conversations.save({
      chatId: CHAT,
      step: null,
      draftOrderId: delivered.id,
    });
    const ordersBefore = world.ordersRepository.snapshot();
    const conversationsBefore = world.conversations.snapshot();

    await expect(cancelOrderAsManager(world, delivered.id)).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
    });

    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.conversations.snapshot()).toEqual(conversationsBefore);
    expect((await world.orders.get(delivered.id))?.state).toBe("delivered");
  });

  it("allows only one of two concurrent Manager cancellations through the operation", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "manager-cancel-concurrent",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });

    const results = await Promise.allSettled([
      cancelOrderAsManager(world, order.id),
      cancelOrderAsManager(world, order.id),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ code: "INVALID_STATE_TRANSITION" });

    const reloaded = await world.orders.get(order.id);
    expect(reloaded).toMatchObject({
      state: "cancelled",
      cancelledAt: NOW,
      updatedAt: NOW,
    });
    expect(await world.orders.findActiveForCustomer(CUSTOMER_PHONE)).toBeNull();
  });
});
