import { afterEach, describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  buildZip,
  cleanupCreatedTempDirs,
  createInRevisionWorld,
  createWorld,
  deliveryJobsFor,
  expectDomainCode,
  makeConfirmedRevision,
  makeRef,
  makeStateOrder,
  postUpload,
  seedDeliverable,
  seedRevision,
  stateSnapshot,
  tempEntries,
  uploadOrderDeliverable,
  validPackageEntries,
} from "./spec-05-ticket-06-harness";
import { header, loginViaHttp } from "./spec-03-ticket-02-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-05-ticket-06 illegal and stale Revision upload rejection", () => {
  const staleOrderStates = [
    "draft",
    "awaiting_acceptance",
    "delivered",
    "cancelled",
  ] as const;

  for (const state of staleOrderStates) {
    it(`rejects a Revision fulfilment upload for a ${state} Order with INVALID_STATE_TRANSITION and no side effects`, async () => {
      const order = makeStateOrder(state, {
        id: `revision-illegal-order-${state}`,
        customerPhone: "+989120006500",
      });
      const world = createWorld({ initialNow: NOW, orders: [order] });
      const original = await seedDeliverable(world, order.id, 1, {
        id: `illegal-${state}-v1`,
        deliveredAt: READY_TIME,
      });
      bindOrderCustomer(world, order);
      seedRevision(
        world,
        makeConfirmedRevision(order.id, {
          id: `revision-illegal-order-${state}`,
        }),
      );
      const before = stateSnapshot(world);
      const documentsBefore = structuredClone(world.gateway.documents);

      await expectDomainCode(
        uploadOrderDeliverable(world, order.id, makeRef({ fileId: `illegal-${state}-file` })),
        "INVALID_STATE_TRANSITION",
      );

      expect(stateSnapshot(world)).toEqual(before);
      expect(world.deliverablesRepository.all()).toEqual([original]);
      expect(world.gateway.uploadCalls).toEqual([]);
      expect(world.gateway.documents).toEqual(documentsBefore);
      expect(tempEntries(world.tempDir)).toEqual([]);
    });
  }

  const nonConfirmedStatuses = ["submitted", "fulfilled", "withdrawn"] as const;

  for (const status of nonConfirmedStatuses) {
    it(`rejects a Revision fulfilment upload on an In Revision Order whose request is ${status} with REVISION_NOT_EDITABLE and no version`, async () => {
      const overrides: Record<string, any> =
        status === "submitted"
          ? {
              status,
              chargeKind: null,
              confirmedAt: null,
              turnaroundDeadlineAt: null,
            }
          : status === "fulfilled"
            ? { status, fulfilledAt: LATER }
            : { status, withdrawnAt: LATER };
      const { world, order, original } = await createInRevisionWorld(
        `revision-non-confirmed-${status}`,
        { requestOverrides: overrides },
      );
      const before = stateSnapshot(world);
      const documentsBefore = structuredClone(world.gateway.documents);

      await expectDomainCode(
        uploadOrderDeliverable(world, order.id, makeRef()),
        "REVISION_NOT_EDITABLE",
      );

      expect(stateSnapshot(world)).toEqual(before);
      expect(world.deliverablesRepository.all()).toEqual([original]);
      expect(world.gateway.uploadCalls).toEqual([]);
      expect(world.gateway.documents).toEqual(documentsBefore);
      expect(tempEntries(world.tempDir)).toEqual([]);
    });
  }

  it("rejects a Revision fulfilment upload on an In Revision Order with no Revision Request at all", async () => {
    const { world, order, original } = await createInRevisionWorld(
      "revision-missing-request",
      { withRequest: false },
    );
    const before = stateSnapshot(world);

    await expectDomainCode(
      uploadOrderDeliverable(world, order.id, makeRef()),
      "REVISION_NOT_EDITABLE",
    );

    expect(stateSnapshot(world)).toEqual(before);
    expect(world.deliverablesRepository.all()).toEqual([original]);
    expect(world.gateway.uploadCalls).toEqual([]);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  it("explains a stale upload for an In Revision Order whose request is no longer Confirmed in Persian without side effects", async () => {
    const { world, order, original } = await createInRevisionWorld(
      "revision-stale-http",
      { requestOverrides: { status: "withdrawn", withdrawnAt: LATER } },
    );
    const login = await loginViaHttp(world as any);
    const before = stateSnapshot(world);
    const documentsBefore = structuredClone(world.gateway.documents);

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      zip: buildZip(validPackageEntries()),
      csrfToken: login.csrfToken,
    });

    expect(response.statusCode).not.toBe(303);
    expect(response.statusCode).not.toBe(502);
    expect(String(response.body)).toMatch(/[\u0600-\u06FF]/);
    expect(header(response, "location")).toBeUndefined();
    expect(world.deliverablesRepository.all()).toEqual([original]);
    expect(world.gateway.documents).toEqual(documentsBefore);
    expect(stateSnapshot(world)).toEqual(before);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });
});

describe("spec-05-ticket-06 concurrent and duplicate Revision fulfilment", () => {
  it("lets only one of two concurrent uploads create a version, fulfil the request, and schedule delivery", async () => {
    const { world, order, request, original } = await createInRevisionWorld(
      "revision-concurrent",
    );

    const results = await Promise.allSettled([
      uploadOrderDeliverable(
        world,
        order.id,
        makeRef({
          messageId: 501,
          fileId: "concurrent-revision-a",
          fileUniqueId: "concurrent-revision-unique-a",
        }),
      ),
      uploadOrderDeliverable(
        world,
        order.id,
        makeRef({
          messageId: 502,
          fileId: "concurrent-revision-b",
          fileUniqueId: "concurrent-revision-unique-b",
        }),
      ),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const error = rejected[0].reason as Error & { code?: string };
    expect(error.message).toMatch(/[\u0600-\u06FF]/);
    expect(["INVALID_STATE_TRANSITION", "REVISION_NOT_EDITABLE"]).toContain(
      error.code,
    );

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versions[0]).toEqual(original);
    expect(versions[1]).toMatchObject({
      version: 2,
      revisionRequestId: request.id,
      deliveredAt: NOW,
    });
    expect(["concurrent-revision-a", "concurrent-revision-b"]).toContain(
      versions[1].telegramFileId,
    );
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "fulfilled",
      fulfilledAt: NOW,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(deliveryJobsFor(world, order.id, 2)).toHaveLength(1);
  });

  it("rejects a duplicate upload after fulfilment with no second version or job", async () => {
    const { world, order, request } = await createInRevisionWorld(
      "revision-duplicate-after-fulfil",
    );
    await uploadOrderDeliverable(
      world,
      order.id,
      makeRef({
        messageId: 510,
        fileId: "duplicate-first-revision",
        fileUniqueId: "duplicate-first-unique",
      }),
    );
    const before = stateSnapshot(world);

    await expectDomainCode(
      uploadOrderDeliverable(
        world,
        order.id,
        makeRef({
          messageId: 511,
          fileId: "duplicate-second-revision",
          fileUniqueId: "duplicate-second-unique",
        }),
      ),
      ["INVALID_STATE_TRANSITION", "REVISION_NOT_EDITABLE"],
    );

    expect(stateSnapshot(world)).toEqual(before);
    expect((await world.deliverables.listVersions(order.id)).map((v: any) => v.version)).toEqual([
      1, 2,
    ]);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "fulfilled",
      fulfilledAt: NOW,
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");
    expect(deliveryJobsFor(world, order.id, 2)).toHaveLength(1);
    expect(world.gateway.uploadCalls).toEqual([]);
    expect(READY_TIME).toBeInstanceOf(Date);
  });
});
