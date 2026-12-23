import { describe, expect, it } from "vitest";
import {
  ALL_STATES,
  CHAT,
  CUSTOMER_PHONE,
  USER_ID,
  combinedTextSince,
  createRuntime,
  createWorld,
  findButtonDataContaining,
  findDetailAndAction,
  hasButtonLabel,
  makeOrder,
  messagesSince,
  sendCallback,
  sendText,
} from "./spec-02-ticket-04-harness";

function collectUrlButtons(messages: any[]) {
  const buttons: any[] = [];
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value.text === "string" && typeof value.url === "string") {
      buttons.push(value);
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(messages.map((message) => message.replyMarkup));
  return buttons;
}

async function openDetail(
  world: ReturnType<typeof createWorld>,
  runtime: ReturnType<typeof createRuntime>,
  orderId: string,
) {
  const listMark = world.gateway.messages.length;
  await sendText(world, runtime, "سفارش‌های من");
  const detailData = findButtonDataContaining(messagesSince(world, listMark), orderId);
  const detailMark = world.gateway.messages.length;
  await sendCallback(world, runtime, detailData);
  return messagesSince(world, detailMark);
}

describe("spec-02-ticket-05 Bot Deposit payment resend", () => {
  it("resends a payment message with the stored invoice link without creating another invoice", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const order = makeOrder({
      id: "resend-existing-invoice",
      customerPhone: CUSTOMER_PHONE,
      state: "draft",
      rush: true,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    world.ordersRepository.seed(order);
    const runtime = createRuntime(world);
    const stored = await runtime.payments.createInvoice({
      id: "existing-invoice",
      target: { orderId: order.id, purpose: "deposit" },
      amountStars: 475,
      link: "https://t.me/$existing-deposit",
      payload: "os:invoice:existing-invoice",
    });
    const paymentData = await findDetailAndAction(
      world,
      runtime,
      order.id,
      "پرداخت پیش‌پرداخت",
    );
    const ordersBefore = world.ordersRepository.snapshot();
    const paymentsBefore = world.paymentsRepository.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, runtime, paymentData);

    expect(world.gateway.invoiceLinks).toHaveLength(0);
    expect([...world.paymentsRepository.invoices.values()]).toHaveLength(1);
    const urlButtons = collectUrlButtons(messagesSince(world, mark));
    expect(urlButtons).toHaveLength(1);
    expect(urlButtons[0]).toMatchObject({
      text: "پرداخت پیش‌پرداخت",
      url: stored.telegramInvoiceLink,
    });
    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
  });

  it("creates the missing Deposit invoice once and then reuses it on a later resend", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const order = makeOrder({
      id: "resend-create-once",
      customerPhone: CUSTOMER_PHONE,
      state: "draft",
      rush: true,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    world.ordersRepository.seed(order);
    const runtime = createRuntime(world);
    const firstData = await findDetailAndAction(
      world,
      runtime,
      order.id,
      "پرداخت پیش‌پرداخت",
    );
    const firstMark = world.gateway.messages.length;

    await sendCallback(world, runtime, firstData);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect(world.gateway.invoiceLinks[0]).toMatchObject({
      currency: "XTR",
      prices: [{ label: expect.any(String), amount: 475 }],
    });
    const invoices = [...world.paymentsRepository.invoices.values()];
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "deposit",
      amountStars: 475,
      payload: world.gateway.invoiceLinks[0].payload,
      telegramInvoiceLink: world.gateway.link,
    });
    expect(invoices[0].payload).toBe(`os:invoice:${invoices[0].id}`);
    expect(collectUrlButtons(messagesSince(world, firstMark))).toEqual([
      expect.objectContaining({
        text: "پرداخت پیش‌پرداخت",
        url: invoices[0].telegramInvoiceLink,
      }),
    ]);

    const secondData = await findDetailAndAction(
      world,
      runtime,
      order.id,
      "پرداخت پیش‌پرداخت",
    );
    const secondMark = world.gateway.messages.length;

    await sendCallback(world, runtime, secondData);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    expect([...world.paymentsRepository.invoices.values()]).toHaveLength(1);
    expect(collectUrlButtons(messagesSince(world, secondMark))).toEqual([
      expect.objectContaining({
        text: "پرداخت پیش‌پرداخت",
        url: invoices[0].telegramInvoiceLink,
      }),
    ]);
  });

  it("rejects resending payment for an incomplete Draft with a Persian reason and no side effect", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const completeOrder = makeOrder({
      id: "resend-incomplete",
      customerPhone: CUSTOMER_PHONE,
      state: "draft",
    });
    world.ordersRepository.seed(completeOrder);
    const runtime = createRuntime(world);
    const paymentData = await findDetailAndAction(
      world,
      runtime,
      completeOrder.id,
      "پرداخت پیش‌پرداخت",
    );
    world.ordersRepository.seed(
      makeOrder({
        id: completeOrder.id,
        customerPhone: CUSTOMER_PHONE,
        state: "draft",
        university: "دانشگاه تهران",
        degree: null,
        major: null,
        title: null,
        rush: null,
        totalStars: null,
        depositStars: null,
        finalPaymentStars: null,
        acceptedAt: null,
        deadlineAt: null,
        readyAt: null,
      }),
    );
    const ordersBefore = world.ordersRepository.snapshot();
    const paymentsBefore = world.paymentsRepository.snapshot();
    const conversationsBefore = world.conversations.snapshot();
    const schedulerBefore = world.scheduler.snapshot();
    const mark = world.gateway.messages.length;

    await sendCallback(world, runtime, paymentData);

    expect(combinedTextSince(world, mark)).toMatch(/[\u0600-\u06FF]/);
    expect(collectUrlButtons(messagesSince(world, mark))).toHaveLength(0);
    expect(world.gateway.invoiceLinks).toHaveLength(0);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(world.conversations.snapshot()).toEqual(conversationsBefore);
    expect(world.scheduler.snapshot()).toEqual(schedulerBefore);
  });

  for (const state of ALL_STATES.filter((candidate) => candidate !== "draft")) {
    it(`does not offer پرداخت پیش‌پرداخت in ${state}`, async () => {
      const world = createWorld();
      world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
      const order = makeOrder({
        id: `no-deposit-action-${state}`,
        customerPhone: CUSTOMER_PHONE,
        state,
        cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
      });
      world.ordersRepository.seed(order);
      const runtime = createRuntime(world);

      const detailMessages = await openDetail(world, runtime, order.id);

      expect(detailMessages.length).toBeGreaterThan(0);
      expect(hasButtonLabel(detailMessages, "پرداخت پیش‌پرداخت")).toBe(false);
    });
  }
});
