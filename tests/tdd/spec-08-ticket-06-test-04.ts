import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  NOW_VALUE,
  READY_NOTICE_TEXT,
  bindCustomerToOrder,
  createTicket06World,
  finalPaymentActionFromMyOrders,
  invoiceEnsureJobs,
  invoicesFor,
  makeDeliverableRef,
  makeTicket05Draft,
  messageJobsForInvoiceLink,
  messagesSince,
  messagesWithUrl,
  readyNoticeMessages,
  runDueJobs,
  sendCallback,
  sendSuccessfulPayment,
  uploadOrderDeliverable,
  urlButtons,
  uuid,
} from "./spec-08-ticket-06-harness";

describe("spec-08-ticket-06 frozen Final Payment through price raise, lost link, replacement, restart and retry", () => {
  it("keeps one 475-Star Final Payment invoice, suppresses obsolete notices after settlement, and releases the latest Deliverable on valid Payment", async () => {
    const order = makeTicket05Draft({
      id: uuid(6401),
      customerPhone: "+989120006401",
      title: "عنوان سناریوی کامل",
    });
    const world = createTicket06World({
      initialNow: NOW_VALUE,
      orders: [order],
    });
    bindCustomerToOrder(world, order);

    const offerId = uuid(9401);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "rush",
      draftOrderId: order.id,
      offerId,
      offerVersion: 1,
    } as any);
    await sendCallback(world, `rush:${offerId}:yes`);

    const frozenRush = await world.orders.get(order.id);
    expect(frozenRush).toMatchObject({
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    const depositInvoices = invoicesFor(world, order.id, "deposit");
    expect(depositInvoices).toHaveLength(1);
    expect(depositInvoices[0].amountStars).toBe(475);

    await sendSuccessfulPayment(world, {
      invoicePayload: depositInvoices[0].payload,
      totalAmount: 475,
      chargeId: "tg-deposit-scenario-6401",
      providerChargeId: "provider-deposit-scenario-6401",
    });
    expect((await world.orders.get(order.id))?.state).toBe(
      "awaiting_acceptance",
    );
    await world.operations.acceptOrder(order.id);
    expect((await world.orders.get(order.id))?.state).toBe("in_progress");

    await world.publishPrices({ professionalBase: 900 });
    expect((await world.pricingRepository.getCurrent())?.professionalBase).toBe(
      900,
    );
    expect(await world.orders.get(order.id)).toMatchObject({
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });

    const linkAttemptsBeforeFinal = world.gateway.invoiceLinks.length;
    const messagesBeforeFinal = world.gateway.messages.length;
    world.gateway.loseNextInvoiceLink();

    await uploadOrderDeliverable(
      world,
      order.id,
      makeDeliverableRef({
        fileId: "tg-scenario-v1",
        fileUniqueId: "tg-scenario-unique-v1",
        messageId: 11,
      }),
    ).catch(() => undefined);

    expect(await world.orders.get(order.id)).toMatchObject({
      state: "awaiting_final_payment",
      readyAt: NOW_VALUE,
      finalPaymentStars: 475,
    });
    expect(invoicesFor(world, order.id, "final_payment")).toEqual([]);
    expect(invoiceEnsureJobs(world, order.id, "final_payment")).toHaveLength(1);
    expect(world.gateway.invoiceLinks).toHaveLength(linkAttemptsBeforeFinal + 1);
    expect(
      messagesSince(world, messagesBeforeFinal).filter((message: any) =>
        message.text?.includes(READY_NOTICE_TEXT),
      ),
    ).toEqual([]);
    const lostFinalPayload =
      world.gateway.invoiceLinks[linkAttemptsBeforeFinal].payload;

    await uploadOrderDeliverable(
      world,
      order.id,
      makeDeliverableRef({
        fileId: "tg-scenario-v2",
        fileUniqueId: "tg-scenario-unique-v2",
        messageId: 12,
      }),
    );
    expect(
      (await world.deliverables.listVersions(order.id)).map(
        (version: any) => version.version,
      ),
    ).toEqual([1, 2]);
    expect(await world.orders.get(order.id)).toMatchObject({
      state: "awaiting_final_payment",
      readyAt: NOW_VALUE,
      finalPaymentStars: 475,
    });
    expect(world.gateway.invoiceLinks).toHaveLength(linkAttemptsBeforeFinal + 1);
    expect(invoicesFor(world, order.id, "final_payment")).toEqual([]);
    expect(invoiceEnsureJobs(world, order.id, "final_payment")).toHaveLength(1);
    expect(
      messagesSince(world, messagesBeforeFinal).filter((message: any) =>
        message.text?.includes(READY_NOTICE_TEXT),
      ),
    ).toEqual([]);

    world.removePricingPointer();
    expect(world.pricingRepository.currentVersion).toBeNull();
    world.restartOperations();

    const job = invoiceEnsureJobs(world, order.id, "final_payment")[0];
    const retryAt = new Date(
      Math.max(world.clock.now().getTime(), new Date(job.runAt).getTime()),
    );
    world.clock.set(retryAt);
    const ran = await runDueJobs(world, retryAt);
    expect(ran).toBeGreaterThanOrEqual(1);

    const finalLinks = world.gateway.invoiceLinks.slice(linkAttemptsBeforeFinal);
    expect(finalLinks).toHaveLength(2);
    expect(finalLinks[0].payload).toBe(lostFinalPayload);
    expect(finalLinks[1].payload).toBe(lostFinalPayload);
    expect(
      finalLinks.map((call: any) =>
        call.prices.reduce((sum: number, price: any) => sum + price.amount, 0),
      ),
    ).toEqual([475, 475]);

    const finalInvoices = invoicesFor(world, order.id, "final_payment");
    expect(finalInvoices).toHaveLength(1);
    const finalInvoice = finalInvoices[0];
    expect(finalInvoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: null,
      purpose: "final_payment",
      amountStars: 475,
      payload: lostFinalPayload,
    });

    const afterRetry = new Date(retryAt.getTime() + 60_000);
    world.clock.set(afterRetry);
    await runDueJobs(world, afterRetry);
    const readyNotices = readyNoticeMessages(world);
    expect(readyNotices).toHaveLength(1);
    expect(
      messagesSince(world, messagesBeforeFinal).filter((message: any) =>
        message.text?.includes(READY_NOTICE_TEXT),
      ),
    ).toHaveLength(1);
    expect(readyNotices[0].text).toContain(READY_NOTICE_TEXT);
    expect(readyNotices[0].text).toContain("۴۷۵");
    expect(
      messagesWithUrl(world, finalInvoice.telegramInvoiceLink).length,
    ).toBeGreaterThanOrEqual(1);

    const keysBeforeRetry = new Set(
      messageJobsForInvoiceLink(
        world,
        finalInvoice.telegramInvoiceLink,
      ).map((jobEntry: any) => jobEntry.dedupeKey),
    );
    const action = await finalPaymentActionFromMyOrders(world, order.id);
    expect(action).toBe("order:final:" + order.id);
    const retryMark = world.gateway.messages.length;
    await sendCallback(world, action);

    expect(world.gateway.invoiceLinks).toHaveLength(linkAttemptsBeforeFinal + 2);
    expect(invoicesFor(world, order.id, "final_payment")).toEqual([
      finalInvoice,
    ]);
    expect(
      urlButtons(messagesSince(world, retryMark)).some(
        (button) => button.url === finalInvoice.telegramInvoiceLink,
      ),
    ).toBe(true);
    const freshRetryJobs = messageJobsForInvoiceLink(
      world,
      finalInvoice.telegramInvoiceLink,
    ).filter((jobEntry: any) => !keysBeforeRetry.has(jobEntry.dedupeKey));
    expect(freshRetryJobs.length).toBeGreaterThanOrEqual(1);

    const settleMark = world.gateway.messages.length;
    await sendSuccessfulPayment(world, {
      invoicePayload: finalInvoice.payload,
      totalAmount: 475,
      chargeId: "tg-final-scenario-6401",
      providerChargeId: "provider-final-scenario-6401",
    });

    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(invoicesFor(world, order.id, "final_payment")).toEqual([
      finalInvoice,
    ]);
    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versions[0].deliveredAt).toBeNull();
    expect(versions[1].deliveredAt).not.toBeNull();
    expect(
      world.scheduler.jobs.some(
        (jobEntry: any) =>
          jobEntry.kind === "telegram.send_document" &&
          jobEntry.dedupeKey === "deliver:" + order.id + ":2",
      ),
    ).toBe(true);

    await runDueJobs(world, new Date(world.clock.now().getTime() + 60_000));

    expect(
      messagesSince(world, settleMark).filter(
        (message: any) =>
          typeof message.text === "string" &&
          (message.text.includes(READY_NOTICE_TEXT) ||
            urlButtons([message]).length > 0),
      ),
    ).toEqual([]);
    expect(readyNoticeMessages(world)).toHaveLength(1);
    expect(
      world.gateway.sendDocumentCalls.some(
        (call: any) => call.fileId === "tg-scenario-v2",
      ),
    ).toBe(true);
    expect(
      world.gateway.sendDocumentCalls.some(
        (call: any) => call.fileId === "tg-scenario-v1",
      ),
    ).toBe(false);
  });
});
