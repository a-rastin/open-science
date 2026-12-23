import { describe, expect, it } from "vitest";
import {
  CONFIRM_TIME,
  confirmRevision,
  createDeliveredWorld,
  reloadRequest,
  submitRevision,
} from "./spec-05-ticket-05-harness";

describe("spec-05-ticket-05 In Revision and the Customer Active Order slot", () => {
  it("frees the Active Order slot when confirmation moves the Order to In Revision so the Customer can start a new Order", async () => {
    const { world, order } = await createDeliveredWorld("active-slot-freed");
    const request = await submitRevision(world, order.id);
    world.clock.set(CONFIRM_TIME);

    await confirmRevision(world, request.id);

    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(await world.orders.findActiveForCustomer(order.customerPhone)).toBeNull();

    const draft = await world.orders.createDraft(order.customerPhone);
    expect(draft).toMatchObject({
      id: expect.any(String),
      customerPhone: order.customerPhone,
      state: "draft",
    });
    expect(await world.orders.findActiveForCustomer(order.customerPhone)).toMatchObject({
      id: draft.id,
      state: "draft",
    });
  });

  it("confirms a Delivered Order into In Revision even when the Customer already started a new Active Order", async () => {
    const { world, order } = await createDeliveredWorld("active-slot-existing");
    const request = await submitRevision(world, order.id);
    const newDraft = await world.orders.createDraft(order.customerPhone);
    world.clock.set(CONFIRM_TIME);

    await confirmRevision(world, request.id);

    expect(await reloadRequest(world, request.id)).toMatchObject({
      status: "confirmed",
      chargeKind: "free",
      confirmedAt: CONFIRM_TIME,
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(await world.orders.get(newDraft.id)).toMatchObject({
      id: newDraft.id,
      state: "draft",
    });
    expect(await world.orders.findActiveForCustomer(order.customerPhone)).toMatchObject({
      id: newDraft.id,
      state: "draft",
    });
  });
});
