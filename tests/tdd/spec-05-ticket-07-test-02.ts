import { describe, expect, it } from "vitest";
import {
  CONFIRM_TIME,
  ONE_MINUTE_MS,
  REVISION_DEADLINE,
  confirmRevision,
  createDeliveredWorld,
  deadlineJobsFor,
  failRevisionWrites,
  runDueRevisionJobs,
  submitRevision,
} from "./spec-05-ticket-07-harness";

async function scheduledDeadlineWorld(id: string) {
  const { world, order } = await createDeliveredWorld(id);
  const request = await submitRevision(world, order.id);
  world.clock.set(CONFIRM_TIME);
  await confirmRevision(world, request.id);
  const job = deadlineJobsFor(world, request.id)[0];
  return { world, order, request, job };
}

function at(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * ONE_MINUTE_MS);
}

describe("spec-05-ticket-07 revision deadline retries and backoff", () => {
  it("retries a transient deadline marker failure with one-minute backoff and marks the request once it succeeds", async () => {
    const { world, order, request, job } = await scheduledDeadlineWorld(
      "t07-retry-transient",
    );
    failRevisionWrites(world, 2);

    world.clock.set(REVISION_DEADLINE);
    expect(await runDueRevisionJobs(world, REVISION_DEADLINE)).toBe(1);
    expect(job.attempts).toBe(1);
    expect(job.status).toBe("pending");
    expect(job.runAt).toEqual(at(REVISION_DEADLINE, 1));
    expect(job.lastError).toContain(
      "simulated revision deadline marker write failure",
    );
    expect((await world.revisions.get(request.id))?.deadlineMissedAt).toBeNull();
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");

    const justBeforeRetry = new Date(at(REVISION_DEADLINE, 1).getTime() - 1);
    world.clock.set(justBeforeRetry);
    expect(await runDueRevisionJobs(world, justBeforeRetry)).toBe(0);
    expect(job.attempts).toBe(1);

    const firstRetry = at(REVISION_DEADLINE, 1);
    world.clock.set(firstRetry);
    expect(await runDueRevisionJobs(world, firstRetry)).toBe(1);
    expect(job.attempts).toBe(2);
    expect(job.status).toBe("pending");
    expect(job.runAt).toEqual(at(firstRetry, 1));

    const secondRetry = at(firstRetry, 1);
    world.clock.set(secondRetry);
    expect(await runDueRevisionJobs(world, secondRetry)).toBe(1);
    expect(job.attempts).toBe(3);
    expect(job.status).toBe("done");
    expect(job.lastError).toBeNull();
    expect((await world.revisions.get(request.id))?.deadlineMissedAt).toEqual(
      secondRetry,
    );
  });

  it("fails after five attempts and leaves the missed marker unset", async () => {
    const { world, request, job } = await scheduledDeadlineWorld(
      "t07-retry-exhausted",
    );
    failRevisionWrites(world, 10);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const now = at(REVISION_DEADLINE, attempt - 1);
      world.clock.set(now);
      expect(await runDueRevisionJobs(world, now)).toBe(1);
      expect(job.attempts).toBe(attempt);
      if (attempt < 5) {
        expect(job.status).toBe("pending");
        expect(job.runAt).toEqual(at(now, 1));
      }
    }

    expect(job.status).toBe("failed");
    expect(job.attempts).toBe(5);
    expect(job.lastError).toContain(
      "simulated revision deadline marker write failure",
    );
    expect((await world.revisions.get(request.id))?.deadlineMissedAt).toBeNull();

    const later = at(REVISION_DEADLINE, 10);
    world.clock.set(later);
    expect(await runDueRevisionJobs(world, later)).toBe(0);
    expect(job.attempts).toBe(5);
  });

  it("re-checks the Confirmed guard on a retry so a request fulfilled after a transient failure gets no missed marker", async () => {
    const { world, request, job } = await scheduledDeadlineWorld(
      "t07-retry-guard",
    );
    failRevisionWrites(world, 1);

    world.clock.set(REVISION_DEADLINE);
    expect(await runDueRevisionJobs(world, REVISION_DEADLINE)).toBe(1);
    expect(job.attempts).toBe(1);
    expect(job.status).toBe("pending");

    await world.revisions.fulfil(request.id);

    const retryAt = at(REVISION_DEADLINE, 1);
    world.clock.set(retryAt);
    expect(await runDueRevisionJobs(world, retryAt)).toBe(1);

    expect(await world.revisions.get(request.id)).toMatchObject({
      id: request.id,
      status: "fulfilled",
      deadlineMissedAt: null,
    });
    expect(job.attempts).toBe(2);
    expect(job.status).toBe("done");
    expect(job.lastError).toBeNull();
  });
});
