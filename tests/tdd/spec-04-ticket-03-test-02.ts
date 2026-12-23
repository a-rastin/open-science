import { afterEach, describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  NOW,
  OTHER_CHAT,
  OTHER_CUSTOMER_PHONE,
  OTHER_USER,
  UNBOUND_CHAT,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  expectPersianMessage,
  finalPaymentSetup,
  preCheckoutUpdate,
  worldSnapshots,
} from "./spec-04-ticket-03-harness";

afterEach(cleanupCreatedTempDirs);

async function expectRejectedWithPersianReason(
  world: ReturnType<typeof createWorld>,
  input: Parameters<typeof preCheckoutUpdate>[0],
) {
  const before = worldSnapshots(world);
  await world.operations.handleUpdate(preCheckoutUpdate(input));
  const answer = world.gateway.preCheckoutAnswers.at(-1);
  expect(answer).toMatchObject({
    preCheckoutQueryId: input.preCheckoutQueryId ?? "pcq-1",
    ok: false,
  });
  expectPersianMessage(answer.errorMessage);
  expect(worldSnapshots(world)).toEqual(before);
  return answer;
}

describe("spec-04-ticket-03 Final Payment pre-checkout payload and owner rejections", () => {
  it("rejects an unknown invoice payload with a Persian reason and no state changes", async () => {
    const { order } = finalPaymentSetup({ orderId: "order-unknown-payload" });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);

    await expectRejectedWithPersianReason(world, {
      invoicePayload: "os:invoice:does-not-exist",
      totalAmount: order.finalPaymentStars,
      preCheckoutQueryId: "pcq-unknown-payload",
    });
  });

  it("rejects malformed and empty invoice payloads as missing invoices", async () => {
    const { order } = finalPaymentSetup({ orderId: "order-malformed-payload" });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);

    await expectRejectedWithPersianReason(world, {
      invoicePayload: "not-an-invoice-payload",
      totalAmount: order.finalPaymentStars,
      preCheckoutQueryId: "pcq-malformed-payload",
    });
    await expectRejectedWithPersianReason(world, {
      invoicePayload: "",
      totalAmount: order.finalPaymentStars,
      preCheckoutQueryId: "pcq-empty-payload",
    });
  });

  it("rejects a Telegram user with no Customer binding", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-unbound-user" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    bindOrderCustomer(world, order);

    await expectRejectedWithPersianReason(world, {
      invoicePayload: invoice.payload,
      totalAmount: invoice.amountStars,
      userId: "unknown-telegram-user",
      preCheckoutQueryId: "pcq-unbound-user",
    });
  });

  it("rejects a Telegram user bound to a different Customer", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-other-owner" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    bindOrderCustomer(world, order);
    world.customers.bind(OTHER_CHAT, OTHER_USER, OTHER_CUSTOMER_PHONE);

    await expectRejectedWithPersianReason(world, {
      invoicePayload: invoice.payload,
      totalAmount: invoice.amountStars,
      chatId: OTHER_CHAT,
      userId: OTHER_USER,
      preCheckoutQueryId: "pcq-other-owner",
    });
  });

  it("rejects a querying Telegram user when the querying chat is bound to a different Customer", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-wrong-query-chat" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    world.customers.bind(CUSTOMER_CHAT, CUSTOMER_USER, order.customerPhone);
    world.customers.bind(OTHER_CHAT, OTHER_USER, OTHER_CUSTOMER_PHONE);

    await expectRejectedWithPersianReason(world, {
      invoicePayload: invoice.payload,
      totalAmount: invoice.amountStars,
      chatId: OTHER_CHAT,
      userId: CUSTOMER_USER,
      preCheckoutQueryId: "pcq-wrong-query-chat",
    });
  });

  it("rejects a querying Telegram user when the querying chat has no Customer binding", async () => {
    const { order, invoice } = finalPaymentSetup({ orderId: "order-unbound-query-chat" });
    const world = createWorld({ initialNow: NOW, orders: [order], invoices: [invoice] });
    world.customers.bind(CUSTOMER_CHAT, CUSTOMER_USER, order.customerPhone);

    await expectRejectedWithPersianReason(world, {
      invoicePayload: invoice.payload,
      totalAmount: invoice.amountStars,
      chatId: UNBOUND_CHAT,
      userId: CUSTOMER_USER,
      preCheckoutQueryId: "pcq-unbound-query-chat",
    });
  });
});
