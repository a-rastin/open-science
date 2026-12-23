import { describe, expect, it } from "vitest";
import {
  CONFIRM_TIME,
  NOW,
  TURNAROUND_MS,
  WINDOW_END,
  confirmRevision,
  createDeliveredWorld,
  deadlineJobsFor,
  getEntitlement,
  reloadRequest,
  snapshotWorld,
  submitRevision,
} from "./spec-05-ticket-05-harness";

describe("spec-05-ticket-05 free-path Revision confirmation", () => {
  it("spends the Free Revision Entitlement only at confirmation and confirms free inside the Revision Window", async () => {
    const { world, order } = await createDeliveredWorld("confirm-free");
    const request = await submitRevision(world, order.id);
    expect(request).toMatchObject({ status: "submitted", feeRequired: false });
    expect((await getEntitlement(world, order.id))?.freeRevisionSpentAt).toBeNull();

    world.clock.set(CONFIRM_TIME);
    await confirmRevision(world, request.id);

    const confirmed = await reloadRequest(world, request.id);
    expect(confirmed).toMatchObject({
      id: request.id,
      orderId: order.id,
      status: "confirmed",
      chargeKind: "free",
      feeRequired: false,
      confirmedAt: CONFIRM_TIME,
      turnaroundDeadlineAt: new Date(CONFIRM_TIME.getTime() + TURNAROUND_MS),
    });
    const entitlement = await getEntitlement(world, order.id);
    expect(entitlement?.freeRevisionSpentAt).toEqual(CONFIRM_TIME);
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");

    const jobs = deadlineJobsFor(world, request.id);
    expect(jobs).toHaveLength(1);
    const job = jobs[0];
    expect(job).toMatchObject({
      kind: "revision.deadline_due",
      dedupeKey: `revision:${request.id}:deadline`,
      runAt: new Date(CONFIRM_TIME.getTime() + TURNAROUND_MS),
      maxAttempts: 5,
      backoffMs: 60_000,
    });
    const payload = job.payload;
    expect(
      payload?.revisionRequestId ?? payload?.requestId ?? payload?.id,
    ).toBe(request.id);
  });

  it("takes the free path at the exact inclusive Revision Window end instant", async () => {
    const { world, order } = await createDeliveredWorld("confirm-window-end");
    const request = await submitRevision(world, order.id);
    world.clock.set(WINDOW_END);

    await confirmRevision(world, request.id);

    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "confirmed",
      chargeKind: "free",
      confirmedAt: WINDOW_END,
      turnaroundDeadlineAt: new Date(WINDOW_END.getTime() + TURNAROUND_MS),
    });
    expect((await getEntitlement(world, order.id))?.freeRevisionSpentAt).toEqual(
      WINDOW_END,
    );
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
  });

  it("lets only one of two concurrent confirmations win and spends the entitlement once", async () => {
    const { world, order } = await createDeliveredWorld("confirm-concurrent");
    const request = await submitRevision(world, order.id);
    world.clock.set(CONFIRM_TIME);

    const results = await Promise.allSettled([
      confirmRevision(world, request.id),
      confirmRevision(world, request.id),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const error = (rejected[0] as PromiseRejectedResult).reason as Error & {
      code?: string;
    };
    expect(error).toBeTruthy();
    expect(error.message).toMatch(/[\u0600-\u06FF]/);

    const confirmed = await reloadRequest(world, request.id);
    expect(confirmed).toMatchObject({
      status: "confirmed",
      chargeKind: "free",
      confirmedAt: CONFIRM_TIME,
    });
    expect((await getEntitlement(world, order.id))?.freeRevisionSpentAt).toEqual(
      CONFIRM_TIME,
    );
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(deadlineJobsFor(world, request.id)).toHaveLength(1);
  });

  it("rolls back the entitlement spend, Order transition, and deadline job when scheduling fails", async () => {
    const { world, order } = await createDeliveredWorld("confirm-rollback");
    const request = await submitRevision(world, order.id);
    world.clock.set(CONFIRM_TIME);
    const before = snapshotWorld(world);
    world.scheduler.failNextSchedule = true;

    await expect(confirmRevision(world, request.id)).rejects.toBeTruthy();

    expect(snapshotWorld(world)).toEqual(before);
    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "submitted",
      chargeKind: null,
      confirmedAt: null,
      turnaroundDeadlineAt: null,
    });
    expect((await getEntitlement(world, order.id))?.freeRevisionSpentAt).toBeNull();
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(deadlineJobsFor(world, request.id)).toEqual([]);

    await confirmRevision(world, request.id);
    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "confirmed",
      chargeKind: "free",
      confirmedAt: CONFIRM_TIME,
    });
  });

  it("does not spend the entitlement on submission or leave any confirmation field set", async () => {
    const { world, order } = await createDeliveredWorld("confirm-not-at-submit");
    const request = await submitRevision(world, order.id);

    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "submitted",
      feeRequired: false,
      chargeKind: null,
      confirmedAt: null,
      turnaroundDeadlineAt: null,
    });
    expect((await getEntitlement(world, order.id))?.freeRevisionSpentAt).toBeNull();
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(NOW).toBeInstanceOf(Date);
  });
});
