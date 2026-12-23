
import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  LATER,
  MANAGER_CHAT_ID,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  createWorld,
  findOrderAction,
  forwardJobFor,
  forwardJobsFor,
  makeDocx,
  makeStateOrder,
  runJob,
  seedDeliverable,
  sendCustomerCallback,
  sendCustomerDocx,
  sendCustomerMessage,
} from "./spec-05-ticket-01-harness";

function deliveredOrder(id: string) {
  return makeStateOrder("delivered", {
    id,
    readyAt: READY_TIME,
    title: `سفارش ${id}`,
  });
}

async function botWorld(id: string) {
  const order = deliveredOrder(id);
  const world = createWorld({ initialNow: NOW, orders: [order] });
  await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
  bindOrderCustomer(world, order);
  const data = await findOrderAction(world, order.id, "درخواست بازنگری");
  await sendCustomerCallback(world, data);
  return { world, order };
}

describe("spec-05-ticket-01 .docx forwarding jobs and dedupe", () => {
  it("enqueues a durable telegram.send_document job for the Manager chat and forwards by file reference without server download", async () => {
    const { world, order } = await botWorld("rev-forward-basic");
    const docx = makeDocx({
      fileId: "tg-docx-forward-1",
      fileUniqueId: "tg-docx-forward-unique-1",
      fileName: "comments.docx",
      fileSize: 5151,
    });

    await sendCustomerDocx(world, docx);
    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toBeTruthy();
    const jobs = forwardJobsFor(world, request!.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "telegram.send_document",
      dedupeKey: `revision:${request!.id}:docx:tg-docx-forward-unique-1`,
      runAt: NOW,
      maxAttempts: 8,
      backoffMs: 5_000,
      status: "pending",
    });

    await runJob(world, jobs[0]);

    expect(world.gateway.referenceCalls).toHaveLength(1);
    expect(world.gateway.referenceCalls[0]).toMatchObject({
      chatId: MANAGER_CHAT_ID,
      fileId: "tg-docx-forward-1",
      fileName: "comments.docx",
    });
    expect(world.gateway.referenceCalls[0].uploadPath).toBeUndefined();
    expect(world.gateway.uploadCalls).toEqual([]);
    expect(world.gateway.documents).toHaveLength(1);
    expect(world.gateway.documents[0]).toMatchObject({
      chatId: MANAGER_CHAT_ID,
      fileId: "tg-docx-forward-1",
      fileName: "comments.docx",
    });
  });

  it("does not enqueue a document forward for text-only content", async () => {
    const { world, order } = await botWorld("rev-forward-text-only");

    await sendCustomerMessage(world, "فقط متن بدون فایل");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toBeTruthy();
    expect(forwardJobsFor(world, request!.id)).toEqual([]);
    expect(world.gateway.referenceCalls).toEqual([]);
    expect(world.gateway.uploadCalls).toEqual([]);
  });

  it("dedupes repeated .docx receipts by request and file unique id while forwarding a replacement file under a new key", async () => {
    const { world, order } = await botWorld("rev-forward-replace");
    const first = makeDocx({
      fileId: "tg-docx-first",
      fileUniqueId: "tg-docx-unique-first",
      fileName: "first.docx",
      fileSize: 1000,
    });
    await sendCustomerDocx(world, first);
    const request = await world.revisions.findActiveForOrder(order.id);
    const firstJob = forwardJobFor(world, request!.id, "tg-docx-unique-first");
    expect(firstJob).toBeTruthy();

    world.clock.set(LATER);
    await sendCustomerDocx(world, first);
    expect(forwardJobsFor(world, request!.id)).toHaveLength(1);
    expect(
      world.scheduler.jobs.filter(
        (job: any) =>
          job.dedupeKey === `revision:${request!.id}:docx:tg-docx-unique-first`,
      ),
    ).toHaveLength(1);

    const replacement = makeDocx({
      fileId: "tg-docx-replacement",
      fileUniqueId: "tg-docx-unique-replacement",
      fileName: "replacement.docx",
      fileSize: 2000,
    });
    await sendCustomerDocx(world, replacement);

    const active = await world.revisions.findActiveForOrder(order.id);
    expect(active).toMatchObject({
      id: request!.id,
      docxFileId: "tg-docx-replacement",
      docxFileUniqueId: "tg-docx-unique-replacement",
      docxFileName: "replacement.docx",
      docxFileSize: 2000,
      docxUpdatedAt: LATER,
    });
    const jobs = forwardJobsFor(world, request!.id);
    expect(jobs.map((job: any) => job.dedupeKey).sort()).toEqual([
      `revision:${request!.id}:docx:tg-docx-unique-first`,
      `revision:${request!.id}:docx:tg-docx-unique-replacement`,
    ]);

    for (const job of jobs) await runJob(world, job);
    expect(world.gateway.documents.map((doc: any) => doc.fileId)).toEqual([
      "tg-docx-first",
      "tg-docx-replacement",
    ]);
    expect(world.gateway.uploadCalls).toEqual([]);
    expect(
      world.gateway.referenceCalls.every(
        (call: any) => call.chatId === MANAGER_CHAT_ID && call.uploadPath === undefined,
      ),
    ).toBe(true);
  });

  it("keeps a failed forward job durable and retryable without creating duplicate scheduled jobs", async () => {
    const { world, order } = await botWorld("rev-forward-retry");
    const docx = makeDocx({
      fileId: "tg-docx-retry",
      fileUniqueId: "tg-docx-retry-unique",
      fileName: "retry.docx",
      fileSize: 999,
    });
    await sendCustomerDocx(world, docx);
    const request = await world.revisions.findActiveForOrder(order.id);
    const jobs = forwardJobsFor(world, request!.id);
    expect(jobs).toHaveLength(1);
    const job = jobs[0];

    world.gateway.sendDocumentError = new Error("Telegram is unavailable");
    const ran = await world.scheduler.runDue(NOW, async (current: any) => {
      await runJob(world, current);
    });
    expect(ran).toBe(1);
    expect(world.scheduler.jobs).toHaveLength(1);
    expect(job.status).toBe("pending");
    expect(job.attempts).toBe(1);
    expect(new Date(job.runAt).getTime()).toBeGreaterThan(NOW.getTime());
    expect(world.gateway.documents).toEqual([]);

    world.gateway.sendDocumentError = null;
    const retryNow = new Date(job.runAt);
    await world.scheduler.runDue(retryNow, async (current: any) => {
      await runJob(world, current);
    });

    expect(world.scheduler.jobs).toHaveLength(1);
    expect(job.status).toBe("done");
    expect(world.gateway.documents).toHaveLength(1);
    expect(world.gateway.documents[0]).toMatchObject({
      chatId: MANAGER_CHAT_ID,
      fileId: "tg-docx-retry",
      fileName: "retry.docx",
    });
    expect(world.gateway.uploadCalls).toEqual([]);
  });
});
