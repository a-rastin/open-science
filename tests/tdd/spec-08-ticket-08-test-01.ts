import { describe, expect, it } from "vitest";
import { parseTelegramUpdate } from "../../src/app/telegram-update";
import type { InvoicePurpose, Payment } from "../../src/modules/payments/index";
import { makeQuotedDraft } from "./spec-08-ticket-04-harness";
import { makeAwaitingFinalOrder } from "./spec-08-ticket-06-harness";
import {
  JUST_BEYOND_WINDOW, bindCustomerToOrder, createTicket07World,
  getManagerOrderPage, loginManager, makeDeliveredOrder, persianDigits,
  revisionFeeInvoices, runDueJobs, seedDeliveredVersion, sendCallback,
  sendMessage, startRevisionIntake, uuid,
} from "./spec-08-ticket-07-harness";

const owner = 81001;
const other = 81002;

async function checkout(purpose: InvoicePurpose, frozen: number, invoiced = frozen) {
  const order = purpose === "deposit" ? makeQuotedDraft()
    : purpose === "final_payment" ? makeAwaitingFinalOrder() : makeDeliveredOrder();
  const world = createTicket07World({ orders: [order], initialNow: JUST_BEYOND_WINDOW });
  bindCustomerToOrder(world, order, String(owner), String(owner));
  world.customers.bind(String(other), String(other), "+989120008102");

  if (purpose === "final_payment") {
    const version = await seedDeliveredVersion(world, order.id);
    await world.deliverablesRepository.update({ ...version, deliveredAt: null });
  }
  if (purpose === "revision_fee") {
    bindCustomerToOrder(world, order);
    await seedDeliveredVersion(world, order.id);
    await world.publishPrices({ revisionFee: 125 });
    await startRevisionIntake(world, order.id);
    await sendMessage(world, "بازنگری متن");
    await runDueJobs(world);
  }

  const invoice = purpose === "revision_fee" ? revisionFeeInvoices(world, order.id)[0] : {
    id: uuid(8801), orderId: order.id, purpose, revisionRequestId: null,
    payload: `os:invoice:${uuid(8801)}`, telegramInvoiceLink: "https://t.me/$ticket08",
    createdAt: world.clock.now(),
  };
  world.paymentsRepository.seedInvoice({ ...invoice, amountStars: invoiced });
  world.removePricingPointer();

  const observation = { invoice_payload: invoice.payload, total_amount: frozen, currency: "XTR" };
  const rows = (): Promise<Payment[]> => world.payments.listForOrder(order.id);
  async function webhook(fields: object) {
    const { update } = parseTelegramUpdate({ update_id: world.nextUpdateId(), ...fields });
    await world.operations.handleUpdate(update);
  }
  async function check(ok: boolean, fields = {}, payer = owner) {
    const before = await rows();
    const id = `query-${world.gateway.preCheckoutAnswers.length}`;
    await webhook({ pre_checkout_query: { id, from: { id: payer }, ...observation, ...fields } });
    expect.soft(world.gateway.preCheckoutAnswers.at(-1)).toMatchObject({
      preCheckoutQueryId: id, ok,
      ...(!ok && { errorMessage: expect.stringMatching(/\p{Script=Arabic}/u) }),
    });
    expect(await rows()).toEqual(before);
  }
  async function pay(charge: string, fields = {}, payer = owner, chat = payer) {
    await webhook({ message: {
      chat: { id: chat }, from: { id: payer },
      successful_payment: {
        ...observation, ...fields, telegram_payment_charge_id: charge,
        provider_payment_charge_id: `provider-${charge}`,
      },
    } });
  }
  async function unchanged(state = order.state, status = "submitted") {
    expect.soft((await world.orders.get(order.id)).state).toBe(state);
    if (purpose === "revision_fee") {
      expect(await world.revisions.get(invoice.revisionRequestId)).toMatchObject({
        status, confirmedAt: null, turnaroundDeadlineAt: null,
      });
    }
    if (purpose === "final_payment") {
      expect.soft((await world.deliverables.currentVersion(order.id)).deliveredAt).toBeNull();
      expect(world.scheduler.jobs.filter((job: { kind: string }) =>
        job.kind === "telegram.send_document")).toHaveLength(0);
      expect(world.gateway.sendDocumentCalls).toHaveLength(0);
    }
  }
  async function review(charge: string, amount = frozen, payer = owner) {
    const matches = (await rows()).filter(row => row.telegramPaymentChargeId === charge);
    expect.soft(matches).toMatchObject([{
      orderId: order.id, purpose, revisionRequestId: invoice.revisionRequestId,
      amountStars: amount, telegramUserId: String(payer), appliedAt: null, refundedAt: null,
    }]);
    const page = await getManagerOrderPage(world, await loginManager(world), order.id);
    expect(page.statusCode).toBe(200);
    const item = page.body.match(/<li>[\s\S]*?<\/li>/g)?.find((li: string) => li.includes(charge));
    expect(item).toContain(`${persianDigits(amount)} ستاره`);
    expect.soft(item).toContain("نیازمند بررسی");
  }
  return { world, order, invoice, rows, check, pay, unchanged, review };
}

describe.each([
  ["deposit", 400, "awaiting_acceptance"],
  ["final_payment", 475, "delivered"],
  ["revision_fee", 125, "delivered"],
] as const)("%s against the frozen obligation without current prices", (purpose, frozen, settled) => {
  it.each([
    ["observed amount", 0, 1, "XTR"],
    ["invoice amount", 1, 0, "XTR"],
    ["frozen amount", 1, 1, "XTR"],
    ["currency", 0, 0, "USD"],
  ] as const)("rejects a mismatched %s and records the actual transfer once", async (_, delta, change, currency) => {
    const c = await checkout(purpose, frozen, frozen + delta);
    const fields = { total_amount: frozen + change, currency };
    await c.check(false, fields);
    await c.unchanged();
    await c.pay("tg-mismatch", fields);
    await c.pay("tg-mismatch", fields);
    await c.review("tg-mismatch", fields.total_amount);
    await c.unchanged();
  });

  it.each([
    ["payer", other, other],
    ["chat alone", owner, other],
    ["user alone", other, owner],
  ] as const)("rechecks the %s after approval", async (_, payer, chat) => {
    const c = await checkout(purpose, frozen);
    await c.check(false, {}, other);
    await c.check(true);
    await c.pay("tg-foreign", {}, payer, chat);
    await c.pay("tg-foreign", {}, payer, chat);
    await c.review("tg-foreign", frozen, payer);
    await c.unchanged();
  });

  it("keeps a charge after cancellation or withdrawal unapplied", async () => {
    const c = await checkout(purpose, frozen);
    await c.check(true);
    if (purpose === "revision_fee") {
      await sendCallback(c.world, `revision:withdraw:${c.invoice.revisionRequestId}`);
    } else {
      await c.world.operations.cancelOrder(c.order.id);
    }
    await c.check(false);
    await c.pay("tg-late");
    await c.pay("tg-late");
    await c.review("tg-late");
    await c.unchanged(purpose === "revision_fee" ? "delivered" : "cancelled", "withdrawn");
  });

  it("applies only the first of two approved charges and preserves refund gates", async () => {
    const c = await checkout(purpose, frozen);
    await c.check(true);
    await c.check(true);
    await c.pay("tg-first");
    await c.pay("tg-first");
    await c.check(false);
    await c.pay("tg-extra");
    await c.pay("tg-extra");
    await c.review("tg-extra");
    const payments = await c.rows();
    expect(payments).toHaveLength(2);
    const first = payments.find(row => row.telegramPaymentChargeId === "tg-first")!;
    expect(first).toMatchObject({ amountStars: frozen, appliedAt: JUST_BEYOND_WINDOW, refundedAt: null });
    await runDueJobs(c.world);
    expect(c.world.gateway.sendDocumentCalls).toHaveLength(purpose === "final_payment" ? 1 : 0);
    await c.world.payments.refundPayment(first.id);
    await c.pay("tg-first");
    expect(await c.rows()).toHaveLength(2);
    expect(await c.world.payments.getPaymentById(first.id)).toMatchObject({
      appliedAt: JUST_BEYOND_WINDOW, refundedAt: JUST_BEYOND_WINDOW,
    });
    expect((await c.world.orders.get(c.order.id)).state).toBe(settled);
    await c.check(purpose === "revision_fee");
    if (purpose === "revision_fee") {
      await c.unchanged();
      await c.pay("tg-replacement");
      expect(await c.world.payments.findApplied({
        orderId: c.order.id, purpose, revisionRequestId: c.invoice.revisionRequestId,
      })).toMatchObject({ telegramPaymentChargeId: "tg-replacement", amountStars: 125 });
    }
  });

  it("never creates a Payment for an unknown payload", async () => {
    const c = await checkout(purpose, frozen);
    const unknown = { invoice_payload: `os:invoice:${uuid(8899)}` };
    await c.check(false, unknown);
    await c.pay("tg-unknown", unknown);
    expect(await c.rows()).toEqual([]);
    await c.unchanged();
  });
});

it("records a known Revision Fee invoice targeting another Order’s Revision Request without applying it", async () => {
  const c = await checkout("revision_fee", 125);
  const second = makeDeliveredOrder({ id: uuid(8802), customerPhone: c.order.customerPhone });
  c.world.ordersRepository.seed(second);
  await seedDeliveredVersion(c.world, second.id);
  c.world.paymentsRepository.seedInvoice({ ...c.invoice, orderId: second.id });
  await c.check(false);
  await c.pay("tg-cross-order");
  await c.pay("tg-cross-order");
  expect(await c.rows()).toEqual([]);
  await c.unchanged();
  expect(await c.world.payments.listForOrder(second.id)).toMatchObject([{
    purpose: "revision_fee", telegramPaymentChargeId: "tg-cross-order",
    amountStars: 125, appliedAt: null, refundedAt: null,
  }]);
  const page = await getManagerOrderPage(c.world, await loginManager(c.world), second.id);
  expect(page.body).toContain("tg-cross-order");
  expect(page.body).toContain("نیازمند بررسی");
});
