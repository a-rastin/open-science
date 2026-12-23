import { expect } from "vitest";
import {
  CUSTOMER_USER,
  NOW,
  QueuedRefundGateway,
  createRefundWorld,
} from "./spec-06-ticket-02-harness";
import {
  CUSTOMER_CHAT,
  makeRevisionFeeInvoice,
  revisionFeePaymentJobs,
} from "./spec-05-ticket-02-harness";
import { makeRevisionWithStatus, makeStateOrder } from "./spec-05-ticket-05-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  LATER,
  NOW,
  createRefundPayments,
  createRefundWorld,
  getWithSession,
  listItemContaining,
  loggedInRefundWorld,
  makePayment,
  makeRevisionRequest,
  makeRevisionWithStatus,
  makeStateOrder,
  paymentItem,
  postForm,
  refundPayment,
  refundPath,
  snapshotRefundWorld,
} from "./spec-06-ticket-02-harness";

export {
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  revisionFeeInvoicesFor,
  revisionFeePaymentJobs,
  revisionFeePaymentMessages,
} from "./spec-05-ticket-02-harness";

let updateCounter = 1000;

export function nextUpdateId(): number {
  updateCounter += 1;
  return updateCounter;
}

export function bindCustomer(
  world: ReturnType<typeof createRefundWorld>,
  order: { customerPhone: string },
): void {
  world.customers.bind(CUSTOMER_CHAT, CUSTOMER_USER, order.customerPhone);
}

export async function sendCustomerCallback(
  world: ReturnType<typeof createRefundWorld>,
  data: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  return world.operations.handleUpdate({
    updateId: nextUpdateId(),
    kind: "callback_query",
    chatId,
    userId,
    data,
  } as any);
}

export async function sendSuccessfulPayment(
  world: ReturnType<typeof createRefundWorld>,
  input: {
    invoicePayload: string;
    totalAmount: number;
    chargeId: string;
    providerChargeId?: string;
    currency?: string;
    chatId?: string;
    userId?: string;
  },
) {
  return world.operations.handleUpdate({
    updateId: nextUpdateId(),
    kind: "successful_payment",
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    telegramPaymentChargeId: input.chargeId,
    providerPaymentChargeId:
      input.providerChargeId ?? `provider-${input.chargeId}`,
  } as any);
}

export function completeDraftOrder(id: string) {
  return makeStateOrder("draft", {
    id,
    title: `سفارش پیش‌نویس ${id}`,
    university: "دانشگاه تهران",
    degree: "professional_doctorate",
    major: "medicine",
    rush: false,
    totalStars: 800,
    depositStars: 400,
    finalPaymentStars: 400,
  });
}

export function feePaymentMessagesFor(
  world: ReturnType<typeof createRefundWorld>,
  invoice: { telegramInvoiceLink: string },
) {
  return (world.gateway as QueuedRefundGateway).messages.filter((message: any) => {
    const markup = JSON.stringify(message.replyMarkup ?? "");
    return (
      markup.includes(invoice.telegramInvoiceLink) ||
      (typeof message.text === "string" &&
        message.text.includes(invoice.telegramInvoiceLink))
    );
  });
}

export function feePaymentJobsFor(
  world: ReturnType<typeof createRefundWorld>,
  invoice: { telegramInvoiceLink: string },
) {
  return revisionFeePaymentJobs(world as any, invoice);
}

export async function setupRefundedRevisionFeeWorld(id: string) {
  const order = makeStateOrder("delivered", {
    id: `order-${id}`,
    title: `سفارش بازپرداخت هزینهٔ بازنگری ${id}`,
  });
  const revision = makeRevisionWithStatus(order.id, "submitted", {
    id: `revision-${id}`,
    contentText: `متن درخواست بازنگری ${id}`,
    feeRequired: true,
  });
  const invoice = makeRevisionFeeInvoice(order.id, revision.id, {
    id: `invoice-${id}`,
    createdAt: NOW,
  });
  const world = createRefundWorld({
    initialNow: NOW,
    orders: [order],
    revisions: [revision],
    invoices: [invoice],
  });
  bindCustomer(world, order);

  await sendCustomerCallback(world, `revision:pay:${revision.id}`);
  await sendSuccessfulPayment(world, {
    invoicePayload: invoice.payload,
    totalAmount: 100,
    chargeId: `tg-charge-${id}-initial`,
    providerChargeId: `provider-${id}-initial`,
  });

  const rows = await world.payments.listForOrder(order.id);
  const applied = rows.find(
    (payment) => payment.appliedAt !== null && payment.refundedAt === null,
  );
  if (!applied) {
    throw new Error("setup failed to record an applied Revision Fee Payment");
  }

  (world.gateway as QueuedRefundGateway).queueRefundSuccess();
  await world.payments.refundPayment(applied.id);
  const refundedPayment = await world.payments.getPaymentById(applied.id);
  if (!refundedPayment || refundedPayment.refundedAt === null) {
    throw new Error("setup failed to refund the applied Revision Fee Payment");
  }

  return { world, order, revision, invoice, refundedPayment };
}

export function expectPersianMessage(value: string) {
  expect(value).toMatch(/[\u0600-\u06FF]/);
}
