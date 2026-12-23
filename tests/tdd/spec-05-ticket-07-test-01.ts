import { describe, expect, it } from "vitest";
import {
  AFTER_REVISION_DEADLINE,
  BEFORE_REVISION_DEADLINE,
  CONFIRM_TIME,
  ONE_MINUTE_MS,
  REVISION_DEADLINE,
  TURNAROUND_MS,
  confirmRevision,
  createConfirmedRevisionWorld,
  createDeliveredWorld,
  deadlineJobsFor,
  runRevisionDeadlineJob,
  sideEffectSnapshot,
  submitRevision,
} from "./spec-05-ticket-07-harness";

describe("spec-05-ticket-07 revision deadline job scheduling and Confirmed guard", () => {
  it("schedules revision.deadline_due at the turnaround deadline with the Revision dedupe key, payload, attempts, and backoff", async () => {
    const { world, order } = await createDeliveredWorld("t07-schedule");
    const request = await submitRevision(world, order.id);
    world.clock.set(CONFIRM_TIME);

    await confirmRevision(world, request.id);

    const jobs = deadlineJobsFor(world, request.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "revision.deadline_due",
      dedupeKey: `revision:${request.id}:deadline`,
      runAt: new Date(CONFIRM_TIME.getTime() + TURNAROUND_MS),
      payload: { revisionRequestId: request.id },
      maxAttempts: 5,
      backoffMs: ONE_MINUTE_MS,
      status: "pending",
    });
  });

  it("persists deadline_missed_at at the due instant only while Confirmed and changes no status, Order, Payment, or outbound message", async () => {
    const { world, order, request } = await createConfirmedRevisionWorld(
      "t07-due-exact",
    );
    world.clock.set(REVISION_DEADLINE);
    const orderBefore = structuredClone(await world.orders.get(order.id));
    const sideEffectsBefore = sideEffectSnapshot(world);

    await runRevisionDeadlineJob(world, request.id);

    expect(await world.revisions.get(request.id)).toMatchObject({
      id: request.id,
      orderId: order.id,
      status: "confirmed",
      chargeKind: "free",
      feeRequired: false,
      confirmedAt: CONFIRM_TIME,
      turnaroundDeadlineAt: REVISION_DEADLINE,
      fulfilledAt: null,
      withdrawnAt: null,
      deadlineMissedAt: REVISION_DEADLINE,
    });
    expect(await world.orders.get(order.id)).toEqual(orderBefore);
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(sideEffectSnapshot(world)).toEqual(sideEffectsBefore);
  });

  it("records deadline_missed_at at the execution Clock time when the job runs after the due instant", async () => {
    const { world, request } = await createConfirmedRevisionWorld(
      "t07-due-after",
      { initialNow: AFTER_REVISION_DEADLINE },
    );

    await runRevisionDeadlineJob(world, request.id);

    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "confirmed",
      deadlineMissedAt: AFTER_REVISION_DEADLINE,
    });
  });

  it("is a no-op before the turnaround deadline", async () => {
    const { world, request } = await createConfirmedRevisionWorld(
      "t07-before-due",
      { initialNow: BEFORE_REVISION_DEADLINE },
    );
    const requestsBefore = world.revisionsRepository.allRequests();
    const sideEffectsBefore = sideEffectSnapshot(world);

    await runRevisionDeadlineJob(world, request.id);

    expect(world.revisionsRepository.allRequests()).toEqual(requestsBefore);
    expect((await world.revisions.get(request.id))?.deadlineMissedAt).toBeNull();
    expect(sideEffectSnapshot(world)).toEqual(sideEffectsBefore);
  });

  for (const status of ["fulfilled", "withdrawn", "submitted"] as const) {
    it(`records no missed marker for a ${status} request at the due instant`, async () => {
      const { world, request } = await createConfirmedRevisionWorld(
        `t07-status-${status}`,
        {
          initialNow: AFTER_REVISION_DEADLINE,
          orderState: "delivered",
          requestStatus: status,
          requestOverrides: {
            status,
            turnaroundDeadlineAt: REVISION_DEADLINE,
            deadlineMissedAt: null,
          },
        },
      );
      const requestsBefore = world.revisionsRepository.allRequests();
      const sideEffectsBefore = sideEffectSnapshot(world);

      await runRevisionDeadlineJob(world, request.id);

      expect(await world.revisions.get(request.id)).toMatchObject({
        id: request.id,
        status,
        deadlineMissedAt: null,
      });
      expect(world.revisionsRepository.allRequests()).toEqual(requestsBefore);
      expect(sideEffectSnapshot(world)).toEqual(sideEffectsBefore);
    });
  }
});
