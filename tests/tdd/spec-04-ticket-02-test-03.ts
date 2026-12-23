import { afterEach, describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  FINAL_PAYMENT_LABEL,
  LATER,
  NOW,
  READY_NOTICE_TEXT,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  findUrlButtons,
  invoicesForOrder,
  makeStateOrder,
  readyNoticeJobs,
  readyNoticeMessages,
  runDueTelegramJobs,
  uploadOrderDeliverable,
} from "./spec-04-ticket-02-harness";

afterEach(cleanupCreatedTempDirs);

function inProgressOrder(id: string) {
  return makeStateOrder("in_progress", {
    id,
    customerPhone: "+989120003001",
    deadlineAt: new Date("2026-06-25T09:00:00.000Z"),
    readyAt: null,
  });
}

function assertReadyNoticeContent(
  world: ReturnType<typeof createWorld>,
  notice: any,
  invoice: any,
) {
  expect(notice.chatId).toBe(CUSTOMER_CHAT);
  expect(notice.text).toContain(READY_NOTICE_TEXT);
  const urlButtons = findUrlButtons([notice], FINAL_PAYMENT_LABEL);
  expect(urlButtons).toHaveLength(1);
  expect(urlButtons[0]).toMatchObject({
    text: FINAL_PAYMENT_LABEL,
    url: invoice.telegramInvoiceLink,
  });
}

describe("spec-04-ticket-02 ready notice and durable job", () => {
  it("attempts the ready notice immediately after commit with the Final Payment action and enqueues one deduped job at the current time", async () => {
    const order = inProgressOrder("ready-immediate");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);

    await uploadOrderDeliverable(world, order.id);

    const invoices = invoicesForOrder(world, order.id);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    const notices = readyNoticeMessages(world);
    expect(notices).toHaveLength(1);
    assertReadyNoticeContent(world, notices[0], invoice);

    expect(world.clock.now()).toEqual(NOW);
    const jobs = readyNoticeJobs(world, order.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].kind).toBe("telegram.send_message");
    expect(jobs[0].dedupeKey).toBe(`order:${order.id}:ready`);
    expect(new Date(jobs[0].runAt).getTime()).toBe(NOW.getTime());
    expect(new Date(jobs[0].runAt).getTime()).toBeLessThan(
      new Date(order.deadlineAt!).getTime(),
    );

    await uploadOrderDeliverable(world, order.id).catch(() => undefined);
    expect(invoicesForOrder(world, order.id)).toHaveLength(1);
    expect(readyNoticeMessages(world)).toHaveLength(1);
    expect(readyNoticeJobs(world, order.id)).toHaveLength(1);
    expect(world.gateway.invoiceLinks).toHaveLength(1);
  });

  it("keeps the ready notice as a durable retryable job on immediate delivery failure and sends it once on retry", async () => {
    const order = inProgressOrder("ready-retry");
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    world.gateway.sendMessageError = new Error("Telegram is unavailable");

    await expect(uploadOrderDeliverable(world, order.id)).resolves.toBeDefined();

    expect(readyNoticeMessages(world)).toEqual([]);
    const jobs = readyNoticeJobs(world, order.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].status).toBe("pending");
    expect(jobs[0].dedupeKey).toBe(`order:${order.id}:ready`);
    expect(invoicesForOrder(world, order.id)).toHaveLength(1);
    expect(world.deliverablesRepository.all()).toHaveLength(1);
    expect(await world.orders.get(order.id)).toMatchObject({
      id: order.id,
      state: "awaiting_final_payment",
      readyAt: NOW,
    });

    const invoice = invoicesForOrder(world, order.id)[0];
    world.gateway.sendMessageError = null;
    const ran = await runDueTelegramJobs(world, NOW);
    expect(ran).toBeGreaterThanOrEqual(1);

    const notices = readyNoticeMessages(world);
    expect(notices).toHaveLength(1);
    assertReadyNoticeContent(world, notices[0], invoice);
    expect(readyNoticeJobs(world, order.id)[0].status).toBe("done");

    await runDueTelegramJobs(world, LATER);
    expect(readyNoticeMessages(world)).toHaveLength(1);
  });
});
