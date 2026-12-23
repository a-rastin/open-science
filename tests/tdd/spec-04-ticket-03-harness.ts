import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  NOW,
  createWorld,
  makeInvoice,
  makeStateOrder,
} from "./spec-04-ticket-02-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  makeInvoice,
  makeStateOrder,
} from "./spec-04-ticket-02-harness";

export const OTHER_CUSTOMER_PHONE = "+989129999999";
export const OTHER_CHAT = "other-customer-chat";
export const OTHER_USER = "other-customer-user";
export const UNBOUND_CHAT = "unbound-chat";

export interface PreCheckoutInput {
  invoicePayload: string;
  totalAmount: number;
  currency?: string;
  userId?: string;
  chatId?: string;
  preCheckoutQueryId?: string;
}

export function preCheckoutUpdate(input: PreCheckoutInput) {
  return {
    updateId: 1,
    kind: "pre_checkout_query" as const,
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    preCheckoutQueryId: input.preCheckoutQueryId ?? "pcq-1",
  };
}

export function makeFinalPayment(overrides: Record<string, any> = {}) {
  return {
    id: "final-payment-1",
    orderId: "order-awaiting_final_payment",
    revisionRequestId: null,
    purpose: "final_payment",
    amountStars: 400,
    telegramPaymentChargeId: "tg-final-charge-1",
    providerPaymentChargeId: "provider-final-charge-1",
    telegramUserId: CUSTOMER_USER,
    paidAt: NOW,
    appliedAt: NOW,
    refundedAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

export function finalPaymentSetup(options: {
  state?: string;
  orderOverrides?: Record<string, any>;
  orderId?: string;
} = {}) {
  const order = makeStateOrder(options.state ?? "awaiting_final_payment", {
    id: options.orderId ?? "order-awaiting_final_payment",
    ...(options.orderOverrides ?? {}),
  });
  const invoice = makeInvoice(order.id, {
    amountStars: order.finalPaymentStars,
    payload: `os:invoice:invoice-${order.id}-final`,
    id: `invoice-${order.id}-final`,
  });
  return { order, invoice };
}

export function worldSnapshots(world: ReturnType<typeof createWorld>) {
  return {
    orders: world.ordersRepository.snapshot(),
    payments: world.paymentsRepository.snapshot(),
    deliverables: world.deliverablesRepository.snapshot(),
    scheduler: world.scheduler.snapshot(),
    conversations: world.conversations.snapshot(),
  };
}

export function expectPersianMessage(message: unknown): void {
  if (typeof message !== "string") {
    throw new Error("expected a Persian rejection message");
  }
  if (!/[\u0600-\u06FF]/.test(message) || message.trim().length === 0) {
    throw new Error(`expected a Persian rejection message, got: ${message}`);
  }
}
