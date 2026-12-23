import { afterEach, describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  finalPaymentScenario,
  queueDocumentSendError,
  queueDocumentSendLoss,
  runDueTelegramJobs,
  seedDeliverable,
  settleWithDeliveryJob,
  telegramError,
} from "./spec-04-ticket-05-harness";

afterEach(cleanupCreatedTempDirs);

async function settledDelivery(id: string, phone: string, fileId: string) {
  const { order, invoice } = finalPaymentScenario(id, phone);
  const world = createWorld({
    initialNow: NOW,
    orders: [order],
    invoices: [invoice],
  });
  bindOrderCustomer(world, order);
  await seedDeliverable(world, order.id, 1, {
    telegramFileId: fileId,
    deliveredAt: null,
  });
  await settleWithDeliveryJob(world, order, invoice);
  const [job] = deliveryJobsFor(world, order.id, 1);
  expect(job).toMatchObject({
    kind: "telegram.send_document",
    dedupeKey: `deliver:${order.id}:1`,
    maxAttempts: 8,
    backoffMs: 5_000,
  });
  return { world, order, invoice, job };
}

describe("spec-04-ticket-05 delivery retries, backoff, and rate limits", () => {
  it("retries delivery up to eight attempts with exponential backoff from five seconds and leaves a failed job with its last error", async () => {
    const { world, order, job } = await settledDelivery(
      "deliver-exponential",
      "+989120005201",
      "stored-exponential-file",
    );
    for (let index = 0; index < 8; index += 1) {
      queueDocumentSendError(
        world,
        telegramError("Telegram is unavailable", { errorCode: 500 }),
      );
    }

    const expectedDelaysMs = [
      5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 320_000,
    ];
    let now = NOW;
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      world.clock.set(now);
      expect(await runDueTelegramJobs(world, now)).toBe(1);
      expect(job.attempts).toBe(attempt);
      expect(world.gateway.referenceSendAttempts).toHaveLength(attempt);
      expect(job.lastError).toContain("Telegram is unavailable");
      if (attempt < 8) {
        expect(job.status).toBe("pending");
        expect(new Date(job.runAt).getTime()).toBe(
          now.getTime() + expectedDelaysMs[attempt - 1],
        );
        now = new Date(job.runAt);
      } else {
        expect(job.status).toBe("failed");
        expect(job.attempts).toBe(8);
      }
    }

    expect(job.status).toBe("failed");
    expect(job.lastError).toContain("Telegram is unavailable");
    expect(world.gateway.documents).toEqual([]);
    expect(job.dedupeKey).toBe(`deliver:${order.id}:1`);

    const later = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    world.clock.set(later);
    expect(await runDueTelegramJobs(world, later)).toBe(0);
    expect(job.attempts).toBe(8);
    expect(world.gateway.referenceSendAttempts).toHaveLength(8);
  });

  it("honors Telegram 429 retry-after instead of the exponential delay", async () => {
    const { world, job } = await settledDelivery(
      "deliver-rate-limit",
      "+989120005202",
      "stored-rate-limit-file",
    );
    queueDocumentSendError(
      world,
      telegramError("Too Many Requests", {
        errorCode: 429,
        retryable: true,
        retryAfterSeconds: 120,
      }),
    );

    await runDueTelegramJobs(world, NOW);

    expect(job.status).toBe("pending");
    expect(job.attempts).toBe(1);
    expect(job.lastError).toContain("Too Many Requests");
    expect(new Date(job.runAt).getTime()).toBe(NOW.getTime() + 120_000);
    expect(world.gateway.referenceSendAttempts).toHaveLength(1);

    const justBefore = new Date(NOW.getTime() + 119_000);
    world.clock.set(justBefore);
    expect(await runDueTelegramJobs(world, justBefore)).toBe(0);
    expect(job.attempts).toBe(1);

    const retryAt = new Date(NOW.getTime() + 120_000);
    world.clock.set(retryAt);
    expect(await runDueTelegramJobs(world, retryAt)).toBe(1);
    expect(job.status).toBe("done");
    expect(job.attempts).toBe(2);
    expect(job.lastError).toBeNull();
    expect(world.gateway.documents).toHaveLength(1);
  });

  it("marks the delivery job done only after Telegram success, keeping last_error while pending", async () => {
    const { world, job } = await settledDelivery(
      "deliver-done-on-success",
      "+989120005203",
      "stored-done-file",
    );
    queueDocumentSendError(
      world,
      telegramError("Temporary Telegram outage", { errorCode: 502 }),
    );

    await runDueTelegramJobs(world, NOW);

    expect(job.status).toBe("pending");
    expect(job.attempts).toBe(1);
    expect(job.lastError).toContain("Temporary Telegram outage");
    expect(world.gateway.referenceSendAttempts).toHaveLength(1);
    expect(world.gateway.documents).toEqual([]);

    const retryAt = new Date(NOW.getTime() + 5_000);
    world.clock.set(retryAt);
    expect(await runDueTelegramJobs(world, retryAt)).toBe(1);

    expect(job.status).toBe("done");
    expect(job.attempts).toBe(2);
    expect(job.lastError).toBeNull();
    expect(world.gateway.documents).toEqual([
      expect.objectContaining({
        chatId: CUSTOMER_CHAT,
        fileId: "stored-done-file",
      }),
    ]);
  });

  it("is at-least-once: re-sends the same document after a lost Telegram response and then completes", async () => {
    const { world, job } = await settledDelivery(
      "deliver-at-least-once",
      "+989120005204",
      "stored-at-least-once-file",
    );
    queueDocumentSendLoss(
      world,
      telegramError("Telegram response lost", { retryable: true }),
    );

    await runDueTelegramJobs(world, NOW);

    expect(job.status).toBe("pending");
    expect(job.attempts).toBe(1);
    expect(job.lastError).toContain("Telegram response lost");
    expect(world.gateway.referenceSendAttempts).toHaveLength(1);
    expect(world.gateway.documents).toHaveLength(1);

    const retryAt = new Date(NOW.getTime() + 5_000);
    world.clock.set(retryAt);
    expect(await runDueTelegramJobs(world, retryAt)).toBe(1);

    expect(job.status).toBe("done");
    expect(job.attempts).toBe(2);
    expect(world.gateway.referenceSendAttempts).toHaveLength(2);
    expect(world.gateway.documents).toHaveLength(2);
    expect(world.gateway.documents.map((document: any) => document.fileId)).toEqual([
      "stored-at-least-once-file",
      "stored-at-least-once-file",
    ]);
    expect(
      world.gateway.documents.every(
        (document: any) => document.chatId === CUSTOMER_CHAT,
      ),
    ).toBe(true);
  });
});
