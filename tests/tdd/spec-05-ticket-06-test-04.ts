import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  NOW,
  READY_TIME,
  createInRevisionWorld,
  makeRef,
  uploadOrderDeliverable,
} from "./spec-05-ticket-06-harness";

describe("spec-05-ticket-06 old Deliverable retention and Revision Window anchor", () => {
  it("keeps old versions intact and first delivered time at the earliest delivered timestamp after a later Revision fulfilment", async () => {
    const { world, order, original } = await createInRevisionWorld("revision-retention");

    await uploadOrderDeliverable(
      world,
      order.id,
      makeRef({
        messageId: 401,
        fileId: "retention-v2-file",
        fileUniqueId: "retention-v2-unique",
      }),
    );

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versions[0]).toEqual(original);
    expect(versions[1]).toMatchObject({
      version: 2,
      telegramFileId: "retention-v2-file",
      uploadedAt: NOW,
      deliveredAt: NOW,
    });
    expect(await world.deliverables.currentVersion(order.id)).toMatchObject({
      version: 2,
      telegramFileId: "retention-v2-file",
    });
    expect(await world.deliverables.firstDeliveredAt(order.id)).toEqual(READY_TIME);
    expect(NOW.getTime()).toBeGreaterThan(READY_TIME.getTime());
  });

  it("never moves the Revision Window anchor so a later Revision Request after the original 30-day window still requires the fee", async () => {
    const { world, order } = await createInRevisionWorld("revision-window-anchor");

    await uploadOrderDeliverable(
      world,
      order.id,
      makeRef({
        messageId: 402,
        fileId: "anchor-v2-file",
        fileUniqueId: "anchor-v2-unique",
      }),
    );
    expect((await world.orders.get(order.id))?.state).toBe("delivered");

    const afterOriginalWindow = new Date(READY_TIME.getTime() + 30 * DAY_MS + 1);
    world.clock.set(afterOriginalWindow);
    const next = await world.revisions.submit(order.id, {
      text: "درخواست بازنگری دوم",
    });

    expect(next).toMatchObject({
      orderId: order.id,
      status: "submitted",
      feeRequired: true,
    });
  });
});
