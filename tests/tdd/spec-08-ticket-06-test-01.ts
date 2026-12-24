import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  FINAL_PAYMENT_LABEL,
  NOW_VALUE,
  READY_NOTICE_TEXT,
  allButtons,
  bindCustomerToOrder,
  createTicket06World,
  invoiceEnsureJobs,
  invoicesFor,
  makeDeliverableRef,
  makeInProgressOrder,
  messagesSince,
  readyNoticeMessages,
  uploadOrderDeliverable,
  uuid,
} from "./spec-08-ticket-06-harness";

describe("spec-08-ticket-06 Final Payment at first readiness", () => {
  it("commits invoice.ensure with first readiness using the frozen second half and sends one combined ready notice despite a price raise", async () => {
    const order = makeInProgressOrder({
      id: uuid(6101),
      customerPhone: "+989120006101",
      title: "عنوان آماده‌سازی",
      rush: true,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
    });
    bindCustomerToOrder(world, order);
    await world.publishPrices({ professionalBase: 900 });
    expect((await world.pricingRepository.getCurrent())?.professionalBase).toBe(
      900,
    );

    const result = await uploadOrderDeliverable(
      world,
      order.id,
      makeDeliverableRef({ fileId: "tg-first-ready-v1" }),
    );
    expect(result.version).toMatchObject({ version: 1, deliveredAt: null });

    const updated = await world.orders.get(order.id);
    expect(updated).toMatchObject({
      id: order.id,
      state: "awaiting_final_payment",
      readyAt: NOW_VALUE,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });

    const jobs = invoiceEnsureJobs(world, order.id, "final_payment");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "invoice.ensure",
      dedupeKey: "invoice:final_payment:" + order.id + ":ensure",
      maxAttempts: 8,
      backoffMs: 5_000,
    });
    expect(new Date(jobs[0].runAt).getTime()).toBeLessThanOrEqual(
      NOW_VALUE.getTime(),
    );

    const invoices = invoicesFor(world, order.id, "final_payment");
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "final_payment",
      amountStars: 475,
      payload: "os:invoice:" + invoice.id,
    });
    expect(invoice.telegramInvoiceLink).toMatch(/^https:/);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const linkCall = world.gateway.invoiceLinks[0];
    expect(linkCall.currency).toBe("XTR");
    expect(linkCall.payload).toBe(invoice.payload);
    expect(
      linkCall.prices.reduce(
        (sum: number, price: any) => sum + price.amount,
        0,
      ),
    ).toBe(475);

    const notices = readyNoticeMessages(world);
    expect(notices).toHaveLength(1);
    const notice = notices[0];
    expect(notice.chatId).toBe(CUSTOMER_CHAT);
    expect(notice.text).toContain(READY_NOTICE_TEXT);
    expect(notice.text).toContain("۴۷۵");
    expect(notice.text).not.toContain("۵۲۵");
    const buttons = allButtons([notice]);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toMatchObject({
      text: FINAL_PAYMENT_LABEL,
      url: invoice.telegramInvoiceLink,
    });

    const customerMessages = world.gateway.messages.filter(
      (message: any) => message.chatId === CUSTOMER_CHAT,
    );
    expect(customerMessages).toHaveLength(1);
    expect(customerMessages[0].text).toContain(READY_NOTICE_TEXT);
  });

  it("rolls back first readiness, the Deliverable version, and the Final Payment job when scheduling fails without calling the Gateway", async () => {
    const order = makeInProgressOrder({
      id: uuid(6102),
      customerPhone: "+989120006102",
    });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
    });
    bindCustomerToOrder(world, order);
    world.scheduler.failNextSchedule = true;

    await expect(
      uploadOrderDeliverable(
        world,
        order.id,
        makeDeliverableRef({ fileId: "tg-rollback-v1" }),
      ),
    ).rejects.toBeInstanceOf(Error);

    expect(await world.orders.get(order.id)).toEqual(order);
    expect(await world.deliverables.listVersions(order.id)).toEqual([]);
    expect(invoiceEnsureJobs(world, order.id, "final_payment")).toEqual([]);
    expect(invoicesFor(world, order.id, "final_payment")).toEqual([]);
    expect(world.gateway.invoiceLinks).toEqual([]);
    expect(world.gateway.messages).toEqual([]);
    expect(messagesSince(world, 0)).toEqual([]);
  });
});
