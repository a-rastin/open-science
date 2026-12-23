import { expect } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  NOW,
  OUTSIDE_WINDOW,
  createDeliveredBotWorld,
  dataSnapshot,
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  makeRevisionRequest,
  revisionFeeInvoicesFor,
  seedRevision,
} from "./spec-05-ticket-02-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  NOW,
  OUTSIDE_WINDOW,
  createDeliveredBotWorld,
  dataSnapshot,
  makeRevisionFeeInvoice,
  makeRevisionFeePayment,
  makeRevisionRequest,
  revisionFeeInvoicesFor,
  seedRevision,
};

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

let preCheckoutSequence = 0;

export function preCheckoutUpdate(input: PreCheckoutInput) {
  preCheckoutSequence += 1;
  return {
    updateId: preCheckoutSequence,
    kind: "pre_checkout_query" as const,
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    preCheckoutQueryId: input.preCheckoutQueryId ?? "pcq-1",
  };
}

export async function sendPreCheckout(
  world: ReturnType<typeof createDeliveredBotWorld>["world"],
  input: PreCheckoutInput,
) {
  await world.operations.handleUpdate(preCheckoutUpdate(input));
  return world.gateway.preCheckoutAnswers.at(-1);
}

export async function rejectPreCheckout(
  world: ReturnType<typeof createDeliveredBotWorld>["world"],
  input: PreCheckoutInput,
  pattern?: RegExp,
) {
  const before = dataSnapshot(world);
  const answer = await sendPreCheckout(world, input);
  expect(answer).toMatchObject({
    preCheckoutQueryId: input.preCheckoutQueryId ?? "pcq-1",
    ok: false,
  });
  expect(typeof answer.errorMessage).toBe("string");
  expect(answer.errorMessage).toMatch(/[\u0600-\u06FF]/);
  if (pattern) expect(answer.errorMessage).toMatch(pattern);
  expect(dataSnapshot(world)).toEqual(before);
  return answer;
}

export async function createRevisionFeeCheckoutWorld(
  id: string,
  options: {
    requestOverrides?: Record<string, any>;
    invoiceOverrides?: Record<string, any>;
    initialNow?: Date;
  } = {},
) {
  const initialNow = options.initialNow ?? OUTSIDE_WINDOW;
  const { world, order } = await createDeliveredBotWorld(id, initialNow);
  const request = seedRevision(
    world,
    makeRevisionRequest(order.id, {
      id: `revision-${id}`,
      contentText: "درخواست بازنگری با هزینه",
      feeRequired: true,
      createdAt: initialNow,
      updatedAt: initialNow,
      ...(options.requestOverrides ?? {}),
    }),
  );
  const invoice = makeRevisionFeeInvoice(order.id, request.id, {
    ...(options.invoiceOverrides ?? {}),
  });
  await world.paymentsRepository.insertInvoice(invoice);
  return { world, order, request, invoice };
}
