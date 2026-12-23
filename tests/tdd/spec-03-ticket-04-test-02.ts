import { describe, expect, it } from "vitest";
import {
  ACCEPT_TIME,
  NORMAL_DEADLINE,
  createWorld,
  makeAwaitingOrder,
} from "./spec-03-ticket-04-harness";

function acceptOrder(world: ReturnType<typeof createWorld>, orderId: string) {
  return (world.operations as any).acceptOrder(orderId);
}

describe("spec-03-ticket-04 acceptance operation", () => {
  it("accepts the Order and schedules an order.deadline_due job at the Deadline with the Order dedupe key", async () => {
    const order = makeAwaitingOrder({ id: "order-job", rush: false });
    const world = createWorld({ initialNow: ACCEPT_TIME, orders: [order] });

    const accepted = await acceptOrder(world, order.id);

    expect(accepted).toMatchObject({
      id: order.id,
      state: "in_progress",
      acceptedAt: ACCEPT_TIME,
      deadlineAt: NORMAL_DEADLINE,
    });
    expect(world.scheduler.jobs).toHaveLength(1);
    const job = world.scheduler.jobs[0];
    expect(job.kind).toBe("order.deadline_due");
    expect(job.dedupeKey).toBe(`order:${order.id}:deadline`);
    expect(job.runAt).toEqual(NORMAL_DEADLINE);
    expect(job.payload).toMatchObject({ orderId: order.id });
  });

  it("rolls back acceptance, Title lock, and the Deadline job when scheduling fails", async () => {
    const order = makeAwaitingOrder({
      id: "order-rollback",
      title: "عنوان اصلی",
      rush: false,
    });
    const world = createWorld({ initialNow: ACCEPT_TIME, orders: [order] });
    const before = world.ordersRepository.snapshot();
    world.scheduler.failNextSchedule = true;

    await expect(acceptOrder(world, order.id)).rejects.toThrow(
      "simulated scheduler failure",
    );

    expect(world.ordersRepository.snapshot()).toEqual(before);
    expect(world.scheduler.jobs).toHaveLength(0);
    expect((await world.orders.get(order.id))?.state).toBe("awaiting_acceptance");
    const retitled = await world.orders.updateTitle(order.id, "عنوان تازه");
    expect(retitled.title).toBe("عنوان تازه");
  });

  it("records a single acceptance and single job under repeated or concurrent submissions without changing timestamps", async () => {
    const order = makeAwaitingOrder({ id: "order-repeat", rush: false });
    const world = createWorld({ initialNow: ACCEPT_TIME, orders: [order] });

    const results = await Promise.allSettled([
      acceptOrder(world, order.id),
      acceptOrder(world, order.id),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ code: "INVALID_STATE_TRANSITION" });
    expect(world.scheduler.jobs).toHaveLength(1);
    expect(world.scheduler.scheduleCalls).toBe(1);

    world.clock.advanceMs(24 * 60 * 60 * 1000);
    await expect(acceptOrder(world, order.id)).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
    });

    const reloaded = await world.orders.get(order.id);
    expect(reloaded?.state).toBe("in_progress");
    expect(reloaded?.acceptedAt).toEqual(ACCEPT_TIME);
    expect(reloaded?.deadlineAt).toEqual(NORMAL_DEADLINE);
    expect(world.scheduler.jobs).toHaveLength(1);
    expect(world.scheduler.scheduleCalls).toBe(1);
  });
});
