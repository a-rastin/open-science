import { afterEach, describe, expect, it } from "vitest";
import {
  buildZip,
  cleanupCreatedTempDirs,
  createWorld,
  expectDomainCode,
  header,
  loggedInWorld,
  makeInvoice,
  makeRef,
  makeStateOrder,
  MAX_PACKAGE_BYTES,
  NOW,
  PACKAGE_FILE_NAME,
  seedDeliverable,
  stateSnapshot,
  submitPackageUpload,
  tempEntries,
  uploadOrderDeliverable,
  validPackageEntries,
} from "./spec-04-ticket-06-harness";

afterEach(cleanupCreatedTempDirs);

async function replacementScenario(id: string) {
  const order = makeStateOrder("awaiting_final_payment", {
    id,
    customerPhone: "+989120006201",
    readyAt: new Date("2026-06-14T09:00:00.000Z"),
    deadlineAt: new Date("2026-06-25T09:00:00.000Z"),
  });
  const invoice = makeInvoice(order.id, {
    id: `invoice-${order.id}-final`,
    amountStars: order.finalPaymentStars,
    payload: `os:invoice:invoice-${order.id}-final`,
  });
  const { world, login } = await loggedInWorld({
    initialNow: NOW,
    orders: [order],
    invoices: [invoice],
  });
  const existing = await seedDeliverable(world, order.id, 1, {
    id: `${order.id}-v1-existing`,
    telegramFileId: "existing-v1-file",
    deliveredAt: null,
  });
  return { order, invoice, world, login, existing };
}

describe("spec-04-ticket-06 failed and oversized replacement uploads", () => {
  it("rejects an invalid replacement package with PACKAGE_INVALID, Persian copy, no new version, and temporary cleanup", async () => {
    const { order, world, login, existing } = await replacementScenario(
      "replace-invalid-http",
    );
    const before = stateSnapshot(world);
    const messagesBefore = world.gateway.messages.length;
    const scheduleCallsBefore = world.scheduler.scheduleCalls;

    const response = await submitPackageUpload(
      world,
      login.rawSessionToken,
      order.id,
      {
        entries: validPackageEntries({ omit: ["slides.html"] }),
        csrfToken: login.csrfToken,
      },
    );

    expect([200, 400, 422]).toContain(response.statusCode);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(String(response.body)).toContain("PACKAGE_INVALID");
    expect(String(response.body)).toMatch(/[\u0600-\u06FF]/);
    expect(String(response.body)).toContain(order.title);
    expect(header(response, "location")).toBeUndefined();
    expect(world.gateway.uploadCalls).toEqual([]);
    expect(world.gateway.deletedMessages).toEqual([]);
    expect(world.deliverablesRepository.all()).toEqual([existing]);
    expect(stateSnapshot(world)).toEqual(before);
    expect(world.scheduler.scheduleCalls).toBe(scheduleCallsBefore);
    expect(world.gateway.messages).toHaveLength(messagesBefore);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  it("re-renders a Persian relay error with no replacement version, state change, or temporary bytes when Telegram fails", async () => {
    const { order, world, login, existing } = await replacementScenario(
      "replace-relay-failure-http",
    );
    world.gateway.sendDocumentError = new Error("Telegram is unavailable");
    const before = stateSnapshot(world);
    const messagesBefore = world.gateway.messages.length;
    const scheduleCallsBefore = world.scheduler.scheduleCalls;

    const response = await submitPackageUpload(
      world,
      login.rawSessionToken,
      order.id,
      {
        zip: buildZip(validPackageEntries()),
        csrfToken: login.csrfToken,
      },
    );

    expect([200, 502]).toContain(response.statusCode);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(String(response.body)).toMatch(/[\u0600-\u06FF]/);
    expect(String(response.body)).toContain(order.title);
    expect(header(response, "location")).toBeUndefined();
    expect(world.gateway.uploadCalls).toHaveLength(1);
    expect(world.gateway.documents).toEqual([]);
    expect(world.gateway.deletedMessages).toEqual([]);
    expect(world.deliverablesRepository.all()).toEqual([existing]);
    expect(stateSnapshot(world)).toEqual(before);
    expect(world.scheduler.scheduleCalls).toBe(scheduleCallsBefore);
    expect(world.gateway.messages).toHaveLength(messagesBefore);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  it(
    "rejects an oversized replacement package with PACKAGE_TOO_LARGE, Persian copy, no new version, and temporary cleanup",
    async () => {
      const { order, world, login, existing } = await replacementScenario(
        "replace-oversize-http",
      );
      const before = stateSnapshot(world);
      const messagesBefore = world.gateway.messages.length;

      const response = await submitPackageUpload(
        world,
        login.rawSessionToken,
        order.id,
        {
          zip: Buffer.alloc(MAX_PACKAGE_BYTES + 1, 0x41),
          csrfToken: login.csrfToken,
        },
      );

      expect([200, 413]).toContain(response.statusCode);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(String(response.body)).toContain("PACKAGE_TOO_LARGE");
      expect(String(response.body)).toMatch(/[\u0600-\u06FF]/);
      expect(header(response, "location")).toBeUndefined();
      expect(world.gateway.uploadCalls).toEqual([]);
      expect(world.deliverablesRepository.all()).toEqual([existing]);
      expect(stateSnapshot(world)).toEqual(before);
      expect(world.gateway.messages).toHaveLength(messagesBefore);
      expect(tempEntries(world.tempDir)).toEqual([]);
    },
    30_000,
  );
});

describe("spec-04-ticket-06 stale upload rejection and concurrency safety", () => {
  const staleStates = [
    "draft",
    "awaiting_acceptance",
    "delivered",
    "in_revision",
    "cancelled",
  ] as const;

  for (const state of staleStates) {
    it(`rejects a stale package upload for a ${state} Order with INVALID_STATE_TRANSITION and no side effects`, async () => {
      const order = makeStateOrder(state, {
        id: `replace-stale-${state}`,
        customerPhone: "+989120006301",
      });
      const world = createWorld({ initialNow: NOW, orders: [order] });
      const before = stateSnapshot(world);
      const messagesBefore = world.gateway.messages.length;
      const documentsBefore = structuredClone(world.gateway.documents);

      await expectDomainCode(
        uploadOrderDeliverable(world, order.id, makeRef({
          fileId: `stale-file-${state}`,
        })),
        "INVALID_STATE_TRANSITION",
      );

      expect(stateSnapshot(world)).toEqual(before);
      expect(world.deliverablesRepository.all()).toEqual([]);
      expect(world.gateway.uploadCalls).toEqual([]);
      expect(world.gateway.messages).toHaveLength(messagesBefore);
      expect(world.gateway.documents).toEqual(documentsBefore);
      expect(tempEntries(world.tempDir)).toEqual([]);
    });

    it(`rejects a stale HTTP package upload for a ${state} Order with Persian copy and no side effects`, async () => {
      const order = makeStateOrder(state, {
        id: `replace-stale-http-${state}`,
        customerPhone: "+989120006304",
      });
      const { world, login } = await loggedInWorld({
        initialNow: NOW,
        orders: [order],
      });
      const before = stateSnapshot(world);

      const response = await submitPackageUpload(
        world,
        login.rawSessionToken,
        order.id,
        {
          csrfToken: login.csrfToken,
        },
      );

      expect(response.statusCode).toBe(200);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(header(response, "location")).toBeUndefined();
      expect(String(response.body)).toMatch(/[\u0600-\u06FF]/);
      expect(String(response.body)).toContain(order.title);
      expect(world.gateway.uploadCalls).toEqual([]);
      expect(stateSnapshot(world)).toEqual(before);
      expect(world.deliverablesRepository.all()).toEqual([]);
      expect(tempEntries(world.tempDir)).toEqual([]);
    });
  }

  it("appends unique sequential replacement versions for concurrent uploads without state or ready-notice changes", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "replace-concurrent",
      customerPhone: "+989120006302",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    const original = await seedDeliverable(world, order.id, 1, {
      id: "replace-concurrent-v1",
      telegramFileId: "initial-v1-file",
      deliveredAt: null,
    });
    const before = stateSnapshot(world);
    const messagesBefore = world.gateway.messages.length;
    const scheduleCallsBefore = world.scheduler.scheduleCalls;

    const [first, second] = await Promise.all([
      uploadOrderDeliverable(
        world,
        order.id,
        makeRef({
          messageId: 201,
          fileId: "concurrent-file-a",
          fileUniqueId: "concurrent-unique-a",
          fileSize: 2101,
        }),
      ),
      uploadOrderDeliverable(
        world,
        order.id,
        makeRef({
          messageId: 202,
          fileId: "concurrent-file-b",
          fileUniqueId: "concurrent-unique-b",
          fileSize: 2102,
        }),
      ),
    ]);

    expect(new Set([first.version.version, second.version.version])).toEqual(
      new Set([2, 3]),
    );
    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2, 3]);
    expect(versions[0]).toEqual(original);
    const replacements = versions.filter((version: any) => version.version !== 1);
    expect(new Set(replacements.map((version: any) => version.telegramFileId))).toEqual(
      new Set(["concurrent-file-a", "concurrent-file-b"]),
    );
    for (const replacement of replacements) {
      expect(replacement).toMatchObject({
        orderId: order.id,
        revisionRequestId: null,
        fileName: PACKAGE_FILE_NAME,
        deliveredAt: null,
        uploadedAt: NOW,
      });
    }

    expect(world.ordersRepository.snapshot()).toEqual(before.orders);
    expect(world.paymentsRepository.snapshot()).toEqual(before.payments);
    expect(world.scheduler.snapshot()).toEqual(before.scheduler);
    expect(world.scheduler.scheduleCalls).toBe(scheduleCallsBefore);
    expect(world.conversations.snapshot()).toEqual(before.conversations);
    expect(world.gateway.messages).toHaveLength(messagesBefore);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  it("rolls back a replacement upload when the unique Order/version constraint rejects its insert", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "replace-constraint-rollback",
      customerPhone: "+989120006303",
    });
    const world = createWorld({ initialNow: NOW, orders: [order] });
    await seedDeliverable(world, order.id, 1, {
      id: "replace-constraint-v1",
      deliveredAt: null,
    });
    const before = stateSnapshot(world);
    const messagesBefore = world.gateway.messages.length;
    const scheduleCallsBefore = world.scheduler.scheduleCalls;
    world.deliverablesRepository.insert = async () => {
      throw new Error("unique (order_id, version) constraint violated");
    };

    await expect(
      uploadOrderDeliverable(
        world,
        order.id,
        makeRef({ fileId: "constraint-rejected-v2" }),
      ),
    ).rejects.toThrow(/unique/i);

    expect(stateSnapshot(world)).toEqual(before);
    expect(world.ordersRepository.snapshot()).toEqual(before.orders);
    expect(world.scheduler.scheduleCalls).toBe(scheduleCallsBefore);
    expect(world.gateway.messages).toHaveLength(messagesBefore);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });
});
