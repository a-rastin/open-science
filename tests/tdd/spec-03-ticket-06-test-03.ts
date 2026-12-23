import { describe, expect, it } from "vitest";
import {
  ACCEPT_TIME,
  NORMAL_DEADLINE,
  ONE_MINUTE_MS,
  createWorld,
  makeAwaitingOrder,
  runDueJobs,
} from "./spec-03-ticket-06-harness";

function jobAtDeadline() {
  const order = makeAwaitingOrder({
    id: "scheduler-deadline-order",
    rush: false,
    deadlineMissedAt: null,
  });
  const world = createWorld({ initialNow: ACCEPT_TIME, orders: [order] });
  return { world, order };
}

describe("spec-03-ticket-06 durable Deadline job scheduling", () => {
  it("schedules order.deadline_due with the Order dedupe key, five attempts, and one-minute backoff", async () => {
    const { world, order } = jobAtDeadline();

    await (world.operations as any).acceptOrder(order.id);

    expect(world.scheduler.jobs).toHaveLength(1);
    const job = world.scheduler.jobs[0];
    expect(job).toMatchObject({
      kind: "order.deadline_due",
      dedupeKey: `order:${order.id}:deadline`,
      runAt: NORMAL_DEADLINE,
      payload: { orderId: order.id },
      maxAttempts: 5,
      backoffMs: ONE_MINUTE_MS,
      status: "pending",
    });
  });

  it("deduplicates repeated scheduling and repeated acceptance through the scheduler seam", async () => {
    const { world, order } = jobAtDeadline();

    await (world.operations as any).acceptOrder(order.id);
    const job = world.scheduler.jobs[0];

    await world.scheduler.schedule({
      kind: "order.deadline_due",
      dedupeKey: `order:${order.id}:deadline`,
      runAt: NORMAL_DEADLINE,
      payload: { orderId: order.id },
      maxAttempts: 5,
      backoffMs: ONE_MINUTE_MS,
    });
    expect(world.scheduler.jobs).toHaveLength(1);

    world.clock.advanceMs(ONE_MINUTE_MS);
    await expect(
      (world.operations as any).acceptOrder(order.id),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });

    expect(world.scheduler.jobs).toHaveLength(1);
    expect(world.scheduler.jobs[0].dedupeKey).toBe(job.dedupeKey);
    expect((await world.orders.get(order.id))?.acceptedAt).toEqual(ACCEPT_TIME);
    expect((await world.orders.get(order.id))?.deadlineAt).toEqual(NORMAL_DEADLINE);
  });

  it("retries a failed Deadline handler with one-minute backoff and marks the Order once it succeeds", async () => {
    const { world, order } = jobAtDeadline();
    await (world.operations as any).acceptOrder(order.id);
    const job = world.scheduler.jobs[0];
    world.ordersRepository.failUpdates = 2;

    world.clock.set(NORMAL_DEADLINE);
    expect(await runDueJobs(world, NORMAL_DEADLINE)).toBe(1);
    expect(job.attempts).toBe(1);
    expect(job.status).toBe("pending");
    expect(job.runAt).toEqual(new Date(NORMAL_DEADLINE.getTime() + ONE_MINUTE_MS));
    expect(job.lastError).toContain("simulated deadline marker write failure");
    expect((await world.orders.get(order.id))?.deadlineMissedAt).toBeNull();

    const justBeforeRetry = new Date(NORMAL_DEADLINE.getTime() + ONE_MINUTE_MS - 1);
    world.clock.set(justBeforeRetry);
    expect(await runDueJobs(world, justBeforeRetry)).toBe(0);
    expect(job.attempts).toBe(1);

    const firstRetry = new Date(NORMAL_DEADLINE.getTime() + ONE_MINUTE_MS);
    world.clock.set(firstRetry);
    expect(await runDueJobs(world, firstRetry)).toBe(1);
    expect(job.attempts).toBe(2);
    expect(job.status).toBe("pending");
    expect(job.runAt).toEqual(new Date(firstRetry.getTime() + ONE_MINUTE_MS));

    const secondRetry = new Date(firstRetry.getTime() + ONE_MINUTE_MS);
    world.clock.set(secondRetry);
    expect(await runDueJobs(world, secondRetry)).toBe(1);
    expect(job.attempts).toBe(3);
    expect(job.status).toBe("done");
    expect(job.lastError).toBeNull();
    expect((await world.orders.get(order.id))?.deadlineMissedAt).toEqual(secondRetry);
  });

  it("leaves the Deadline still due across retries and fails after five attempts", async () => {
    const { world, order } = jobAtDeadline();
    await (world.operations as any).acceptOrder(order.id);
    const job = world.scheduler.jobs[0];
    world.ordersRepository.failUpdates = 10;

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const now = new Date(NORMAL_DEADLINE.getTime() + (attempt - 1) * ONE_MINUTE_MS);
      world.clock.set(now);
      expect(await runDueJobs(world, now)).toBe(1);
      expect(job.attempts).toBe(attempt);
      if (attempt < 5) {
        expect(job.status).toBe("pending");
        expect(job.runAt).toEqual(new Date(now.getTime() + ONE_MINUTE_MS));
      }
    }

    expect(job.status).toBe("failed");
    expect(job.attempts).toBe(5);
    expect(job.lastError).toContain("simulated deadline marker write failure");
    expect((await world.orders.get(order.id))?.deadlineMissedAt).toBeNull();

    const later = new Date(NORMAL_DEADLINE.getTime() + 10 * ONE_MINUTE_MS);
    world.clock.set(later);
    expect(await runDueJobs(world, later)).toBe(0);
    expect(job.attempts).toBe(5);
  });
});
