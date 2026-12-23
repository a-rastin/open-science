import { afterEach, describe, expect, it } from "vitest";
import {
  ALL_ORDER_STATES,
  CUSTOMER_CHAT,
  FILE_RETRIEVAL_LABEL,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  findMyOrdersAction,
  hasButtonLabel,
  makeStateOrder,
  openOrderDetailFromMyOrders,
  runDueTelegramJobs,
  sendCustomerCallback,
  seedDeliverable,
} from "./spec-04-ticket-05-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-05 دریافت فایل‌ها action in سفارش‌های من", () => {
  it("offers دریافت فایل‌ها only for a Delivered Order with a released Deliverable", async () => {
    for (const state of ALL_ORDER_STATES) {
      const order = makeStateOrder(state, {
        id: `files-action-${state}`,
        customerPhone: "+989120005301",
      });
      const world = createWorld({ initialNow: NOW, orders: [order] });
      bindOrderCustomer(world, order);
      await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });

      const detailMessages = await openOrderDetailFromMyOrders(world, order.id);

      expect(detailMessages.length).toBeGreaterThan(0);
      expect(hasButtonLabel(detailMessages, FILE_RETRIEVAL_LABEL)).toBe(
        state === "delivered",
      );
    }
  });

  it("hides دریافت فایل‌ها for a Delivered Order with no released Deliverable", async () => {
    const releasedOrder = makeStateOrder("delivered", {
      id: "files-hidden-visible-baseline",
      customerPhone: "+989120005302",
    });
    const releasedWorld = createWorld({
      initialNow: NOW,
      orders: [releasedOrder],
    });
    bindOrderCustomer(releasedWorld, releasedOrder);
    await seedDeliverable(releasedWorld, releasedOrder.id, 1, {
      deliveredAt: READY_TIME,
    });
    const releasedDetail = await openOrderDetailFromMyOrders(
      releasedWorld,
      releasedOrder.id,
    );
    expect(hasButtonLabel(releasedDetail, FILE_RETRIEVAL_LABEL)).toBe(true);

    const scenarios = [
      { name: "no-version", seed: false },
      { name: "unreleased-version", seed: true },
    ] as const;
    for (const scenario of scenarios) {
      const order = makeStateOrder("delivered", {
        id: `files-hidden-${scenario.name}`,
        customerPhone: "+989120005302",
      });
      const world = createWorld({ initialNow: NOW, orders: [order] });
      bindOrderCustomer(world, order);
      if (scenario.seed) {
        await seedDeliverable(world, order.id, 1, { deliveredAt: null });
      }

      const detailMessages = await openOrderDetailFromMyOrders(world, order.id);

      expect(hasButtonLabel(detailMessages, FILE_RETRIEVAL_LABEL)).toBe(false);
    }
  });

  it("enqueues delivery of the current released Deliverable version and is idempotent under dedupe", async () => {
    const order = makeStateOrder("delivered", {
      id: "files-resend-current",
      customerPhone: "+989120005303",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    bindOrderCustomer(world, order);
    await seedDeliverable(world, order.id, 1, {
      deliveredAt: READY_TIME,
      telegramFileId: "stored-v1",
    });
    await seedDeliverable(world, order.id, 2, {
      deliveredAt: READY_TIME,
      telegramFileId: "stored-v2",
    });

    const actionData = await findMyOrdersAction(
      world,
      order.id,
      FILE_RETRIEVAL_LABEL,
    );
    const ordersBefore = world.ordersRepository.snapshot();
    const paymentsBefore = world.paymentsRepository.snapshot();
    const deliverablesBefore = world.deliverablesRepository.snapshot();
    const conversationsBefore = world.conversations.snapshot();
    const referenceAttemptsBefore = world.gateway.referenceSendAttempts.length;
    const documentsBefore = structuredClone(world.gateway.documents);

    await sendCustomerCallback(world, actionData);

    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(world.deliverablesRepository.snapshot()).toEqual(deliverablesBefore);
    expect(world.conversations.snapshot()).toEqual(conversationsBefore);
    expect(world.gateway.referenceSendAttempts).toHaveLength(
      referenceAttemptsBefore,
    );
    expect(world.gateway.documents).toEqual(documentsBefore);

    const jobs = deliveryJobsFor(world, order.id, 2);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "telegram.send_document",
      dedupeKey: `deliver:${order.id}:2`,
      maxAttempts: 8,
      backoffMs: 5_000,
      status: "pending",
    });
    expect(new Date(jobs[0].runAt).getTime()).toBe(NOW.getTime());
    expect(deliveryJobsFor(world, order.id, 1)).toHaveLength(0);

    const schedulerAfterFirst = world.scheduler.snapshot();
    await sendCustomerCallback(world, actionData);
    expect(world.scheduler.snapshot()).toEqual(schedulerAfterFirst);
    expect(deliveryJobsFor(world, order.id, 2)).toHaveLength(1);

    world.clock.set(NOW);
    const ran = await runDueTelegramJobs(world, NOW);

    expect(ran).toBeGreaterThanOrEqual(1);
    expect(jobs[0].status).toBe("done");
    expect(world.gateway.referenceSendAttempts).toHaveLength(
      referenceAttemptsBefore + 1,
    );
    expect(world.gateway.referenceSendAttempts.at(-1)).toMatchObject({
      chatId: CUSTOMER_CHAT,
      fileId: "stored-v2",
    });
    expect(world.gateway.referenceSendAttempts.at(-1).uploadPath).toBeUndefined();
    expect(world.gateway.documents.at(-1)).toMatchObject({
      chatId: CUSTOMER_CHAT,
      fileId: "stored-v2",
    });
    expect(
      (await world.deliverables.listVersions(order.id)).map(
        (version: any) => version.version,
      ),
    ).toEqual([1, 2]);
  });
});
