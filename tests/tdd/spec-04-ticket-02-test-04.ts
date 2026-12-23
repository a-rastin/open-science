import { afterEach, describe, expect, it } from "vitest";
import {
  ALL_ORDER_STATES,
  FINAL_PAYMENT_LABEL,
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  findButtonData,
  findMyOrdersAction,
  findUrlButtons,
  hasButtonLabel,
  invoicesForOrder,
  makeInvoice,
  makeStateOrder,
  openOrderDetailFromMyOrders,
  runDueTelegramJobs,
  sendCustomerCallback,
  toPersianDigits,
} from "./spec-04-ticket-02-harness";

afterEach(cleanupCreatedTempDirs);

function messagesSince(world: ReturnType<typeof createWorld>, mark: number) {
  return world.gateway.messages.slice(mark);
}

function textOf(messages: any[]): string {
  return messages.map((message) => message.text ?? "").join("\n");
}

async function awaitingOrderAction(
  world: ReturnType<typeof createWorld>,
  orderId: string,
): Promise<string> {
  const detailMessages = await openOrderDetailFromMyOrders(world, orderId);
  return findButtonData(detailMessages, FINAL_PAYMENT_LABEL);
}

describe("spec-04-ticket-02 My Orders Final Payment action", () => {
  it("offers پرداخت تسویه only for an Awaiting Final Payment Order", async () => {
    for (const state of ALL_ORDER_STATES) {
      const order = makeStateOrder(state, {
        id: `final-action-visibility-${state}`,
        customerPhone: "+989120004001",
        title: `عنوان ${state}`,
      });
      const world = createWorld({ initialNow: NOW, orders: [order] });
      bindOrderCustomer(world, order);

      const detailMessages = await openOrderDetailFromMyOrders(world, order.id);

      expect(detailMessages.length).toBeGreaterThan(0);
      expect(hasButtonLabel(detailMessages, FINAL_PAYMENT_LABEL)).toBe(
        state === "awaiting_final_payment",
      );
    }
  });

  it("resends the Final Payment payment message with the stored invoice link without creating another invoice and renders Stars in Persian digits", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "final-action-resend-existing",
      customerPhone: "+989120004002",
      rush: true,
      totalStars: 1150,
      depositStars: 575,
      finalPaymentStars: 575,
    });
    const existing = makeInvoice(order.id, {
      id: "existing-final-resend",
      amountStars: 575,
      payload: "os:invoice:existing-final-resend",
      telegramInvoiceLink: "https://t.me/$existing-final-resend",
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [existing],
    });
    bindOrderCustomer(world, order);

    const detailMessages = await openOrderDetailFromMyOrders(world, order.id);
    const detailText = textOf(detailMessages);
    expect(detailText).toContain(toPersianDigits(575));
    expect(detailText).not.toContain("575");
    const actionData = findButtonData(detailMessages, FINAL_PAYMENT_LABEL);
    const ordersBefore = world.ordersRepository.snapshot();
    const paymentsBefore = world.paymentsRepository.snapshot();
    const mark = world.gateway.messages.length;

    await sendCustomerCallback(world, actionData);

    expect(world.gateway.invoiceLinks).toHaveLength(0);
    const invoices = invoicesForOrder(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toEqual(existing);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);

    const paymentMessages = messagesSince(world, mark);
    expect(textOf(paymentMessages)).toMatch(/[\u0600-\u06FF]/);
    const urlButtons = findUrlButtons(paymentMessages, FINAL_PAYMENT_LABEL);
    expect(urlButtons).toHaveLength(1);
    expect(urlButtons[0]).toMatchObject({
      text: FINAL_PAYMENT_LABEL,
      url: existing.telegramInvoiceLink,
    });
    expect(
      world.scheduler.jobs.some(
        (job: any) => job.kind === "telegram.send_message",
      ),
    ).toBe(true);
  });

  it("creates a missing Final Payment invoice once on the first payment action and reuses it on repeated requests", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "final-action-create-once",
      customerPhone: "+989120004003",
      degree: "clinical_specialty_doctorate",
      major: "internal_medicine",
      totalStars: 1000,
      depositStars: 500,
      finalPaymentStars: 500,
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);

    const actionData = await awaitingOrderAction(world, order.id);
    const ordersBefore = world.ordersRepository.snapshot();
    const mark = world.gateway.messages.length;

    await sendCustomerCallback(world, actionData);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const linkCall = world.gateway.invoiceLinks[0];
    expect(linkCall.currency).toBe("XTR");
    expect(
      linkCall.prices.reduce(
        (sum: number, price: any) => sum + price.amount,
        0,
      ),
    ).toBe(500);
    const invoices = invoicesForOrder(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "final_payment",
      amountStars: 500,
      payload: `os:invoice:${invoice.id}`,
      telegramInvoiceLink: expect.any(String),
    });
    expect(linkCall.payload).toBe(invoice.payload);

    const firstButtons = findUrlButtons(
      messagesSince(world, mark),
      FINAL_PAYMENT_LABEL,
    );
    expect(firstButtons).toHaveLength(1);
    expect(firstButtons[0]).toMatchObject({
      text: FINAL_PAYMENT_LABEL,
      url: invoice.telegramInvoiceLink,
    });
    expect(
      world.scheduler.jobs.some(
        (job: any) => job.kind === "telegram.send_message",
      ),
    ).toBe(true);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(await world.orders.get(order.id)).toEqual(order);

    const secondActionData = await awaitingOrderAction(world, order.id);
    const secondMark = world.gateway.messages.length;
    await sendCustomerCallback(world, secondActionData);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect(invoicesForOrder(world, order.id)).toHaveLength(1);
    expect(invoicesForOrder(world, order.id)[0]).toEqual(invoice);
    const secondButtons = findUrlButtons(
      messagesSince(world, secondMark),
      FINAL_PAYMENT_LABEL,
    );
    expect(secondButtons).toHaveLength(1);
    expect(secondButtons[0]).toMatchObject({
      text: FINAL_PAYMENT_LABEL,
      url: invoice.telegramInvoiceLink,
    });
    expect(await world.orders.get(order.id)).toEqual(order);
  });

  it("rejects stale پرداخت تسویه callbacks in other Order states with a Persian explanation and no side effects", async () => {
    for (const state of ALL_ORDER_STATES) {
      if (state === "awaiting_final_payment") continue;
      const order = makeStateOrder("awaiting_final_payment", {
        id: `final-action-stale-${state}`,
        customerPhone: "+989120004004",
        title: `عنوان ${state}`,
      });
      const world = createWorld({ initialNow: NOW, orders: [order] });
      bindOrderCustomer(world, order);
      const actionData = await awaitingOrderAction(world, order.id);

      world.ordersRepository.seed({
        ...order,
        state,
        cancelledAt: state === "cancelled" ? NOW : null,
      });
      const ordersBefore = world.ordersRepository.snapshot();
      const paymentsBefore = world.paymentsRepository.snapshot();
      const schedulerBefore = world.scheduler.snapshot();
      const conversationsBefore = world.conversations.snapshot();
      const mark = world.gateway.messages.length;

      await sendCustomerCallback(world, actionData);

      const messages = messagesSince(world, mark);
      expect(messages.length).toBeGreaterThan(0);
      expect(textOf(messages)).toMatch(/[\u0600-\u06FF]/);
      expect(findUrlButtons(messages)).toHaveLength(0);
      expect(world.gateway.invoiceLinks).toHaveLength(0);
      expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
      expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
      expect(world.scheduler.snapshot()).toEqual(schedulerBefore);
      expect(world.conversations.snapshot()).toEqual(conversationsBefore);
      expect((await world.orders.get(order.id))?.state).toBe(state);
    }
  });

  it("keeps the Final Payment payment message as a durable retryable job when immediate delivery fails", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "final-action-retry",
      customerPhone: "+989120004005",
    });
    const existing = makeInvoice(order.id, {
      id: "existing-final-retry",
      amountStars: order.finalPaymentStars,
      payload: "os:invoice:existing-final-retry",
      telegramInvoiceLink: "https://t.me/$existing-final-retry",
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [existing],
    });
    bindOrderCustomer(world, order);
    const actionData = await awaitingOrderAction(world, order.id);
    world.gateway.sendMessageError = new Error("Telegram is unavailable");
    const mark = world.gateway.messages.length;

    await sendCustomerCallback(world, actionData);

    expect(findUrlButtons(messagesSince(world, mark), FINAL_PAYMENT_LABEL)).toEqual([]);
    const pendingJobs = world.scheduler.jobs.filter(
      (job: any) =>
        job.kind === "telegram.send_message" && job.status === "pending",
    );
    expect(pendingJobs.length).toBeGreaterThanOrEqual(1);
    expect(invoicesForOrder(world, order.id)).toEqual([existing]);

    world.gateway.sendMessageError = null;
    await runDueTelegramJobs(world, NOW);

    const sent = findUrlButtons(
      messagesSince(world, mark),
      FINAL_PAYMENT_LABEL,
    );
    expect(sent.length).toBeGreaterThanOrEqual(1);
    expect(sent[0]).toMatchObject({
      text: FINAL_PAYMENT_LABEL,
      url: existing.telegramInvoiceLink,
    });
    expect(invoicesForOrder(world, order.id)).toEqual([existing]);

    const countAfterRetry = findUrlButtons(
      messagesSince(world, mark),
      FINAL_PAYMENT_LABEL,
    ).length;
    await runDueTelegramJobs(world, new Date(NOW.getTime() + 60 * 60 * 1000));
    expect(
      findUrlButtons(messagesSince(world, mark), FINAL_PAYMENT_LABEL).length,
    ).toBe(countAfterRetry);
  });
});
