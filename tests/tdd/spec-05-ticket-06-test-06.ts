import { afterEach, describe, expect, it } from "vitest";
import {
  NOW,
  cleanupCreatedTempDirs,
  createInRevisionWorld,
  deliveryJobsFor,
  makeRef,
  stateSnapshot,
  tempEntries,
  uploadOrderDeliverable,
} from "./spec-05-ticket-06-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-05-ticket-06 transactional rollback on Revision fulfilment failure", () => {
  it("rolls back the new version, request fulfilment, Order return, and package send job when scheduling fails, then succeeds on retry", async () => {
    const { world, order, request, original } = await createInRevisionWorld(
      "revision-rollback-schedule",
    );
    const before = stateSnapshot(world);
    world.scheduler.failNextSchedule = true;
    const ref = makeRef({
      messageId: 601,
      fileId: "rollback-retry-file",
      fileUniqueId: "rollback-retry-unique",
    });

    await expect(uploadOrderDeliverable(world, order.id, ref)).rejects.toThrow(
      /simulated scheduler failure/,
    );

    expect(stateSnapshot(world)).toEqual(before);
    expect(world.deliverablesRepository.all()).toEqual([original]);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "confirmed",
      fulfilledAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(deliveryJobsFor(world, order.id, 2)).toEqual([]);
    expect(tempEntries(world.tempDir)).toEqual([]);

    await uploadOrderDeliverable(world, order.id, ref);

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versions[1]).toMatchObject({
      orderId: order.id,
      version: 2,
      revisionRequestId: request.id,
      deliveredAt: NOW,
    });
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "fulfilled",
      fulfilledAt: NOW,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(deliveryJobsFor(world, order.id, 2)).toHaveLength(1);
  });

  it("rolls back all fulfilment changes when the unique Revision Request association rejects the new version insert", async () => {
    const { world, order, request, original } = await createInRevisionWorld(
      "revision-rollback-constraint",
    );
    const before = stateSnapshot(world);
    const originalInsert = world.deliverablesRepository.insert.bind(
      world.deliverablesRepository,
    );
    world.deliverablesRepository.insert = async () => {
      throw new Error("unique revision_request_id constraint violated");
    };

    await expect(
      uploadOrderDeliverable(
        world,
        order.id,
        makeRef({
          messageId: 602,
          fileId: "rollback-constraint-file",
          fileUniqueId: "rollback-constraint-unique",
        }),
      ),
    ).rejects.toThrow(/unique/i);

    expect(stateSnapshot(world)).toEqual(before);
    expect(world.deliverablesRepository.all()).toEqual([original]);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "confirmed",
      fulfilledAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(deliveryJobsFor(world, order.id, 2)).toEqual([]);

    world.deliverablesRepository.insert = originalInsert;
    await uploadOrderDeliverable(
      world,
      order.id,
      makeRef({
        messageId: 603,
        fileId: "rollback-constraint-retry-file",
        fileUniqueId: "rollback-constraint-retry-unique",
      }),
    );
    expect((await world.deliverables.listVersions(order.id)).map((v: any) => v.version)).toEqual([
      1, 2,
    ]);
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
  });
});
