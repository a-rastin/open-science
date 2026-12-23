import { afterEach, describe, expect, it } from "vitest";
import {
  DomainError,
  FLASH_COOKIE,
  MAX_PACKAGE_BYTES,
  NOW,
  authRefusal,
  cleanupCreatedTempDirs,
  findCookie,
  header,
  loggedInWorld,
  makeStateOrder,
  postUpload,
  tempEntries,
  validPackageEntries,
} from "./spec-04-ticket-01-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-01 upload seam authentication and CSRF protection", () => {
  it("requires a Manager session and rejects missing or wrong CSRF tokens with a Persian error and no side effects", async () => {
    const order = makeStateOrder("in_progress", {
      id: "upload-protected",
      readyAt: null,
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    const ordersBefore = world.ordersRepository.snapshot();
    const deliverablesBefore = world.deliverablesRepository.snapshot();

    for (const token of [null, "invalid-session-token"]) {
      const anonymous = await postUpload(world, token, order.id, {
        csrfToken: login.csrfToken,
      });
      expect(authRefusal(anonymous)).toBe("redirect");
    }

    for (const csrfToken of [undefined, "wrong-csrf-token"]) {
      const response = await postUpload(
        world,
        login.rawSessionToken,
        order.id,
        { csrfToken },
      );

      expect([200, 400, 403]).toContain(response.statusCode);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expect(header(response, "location")).toBeUndefined();
      expect(findCookie(response, FLASH_COOKIE)).toBeUndefined();
    }

    expect(world.gateway.uploadCalls).toEqual([]);
    expect(world.deliverablesRepository.snapshot()).toEqual(deliverablesBefore);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect((await world.orders.get(order.id))?.state).toBe("in_progress");
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  it("rejects a multipart post without a package field file with Persian copy and no side effects", async () => {
    const order = makeStateOrder("in_progress", {
      id: "upload-missing-field",
      readyAt: null,
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    const ordersBefore = world.ordersRepository.snapshot();

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      csrfToken: login.csrfToken,
      fieldName: "wrong_field",
    });

    expect([200, 400, 422]).toContain(response.statusCode);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(header(response, "location")).toBeUndefined();
    expect(world.gateway.uploadCalls).toEqual([]);
    expect(world.deliverablesRepository.all()).toEqual([]);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });
});

describe("spec-04-ticket-01 upload seam rejections and rollback", () => {
  it(
    "rejects an oversize upload with PACKAGE_TOO_LARGE, Persian copy, no metadata, no state change, no relay, and temporary cleanup",
    async () => {
      const order = makeStateOrder("in_progress", {
        id: "upload-oversize",
        readyAt: null,
      });
      const { world, login } = await loggedInWorld({
        initialNow: NOW,
        orders: [order],
      });
      const ordersBefore = world.ordersRepository.snapshot();

      const response = await postUpload(world, login.rawSessionToken, order.id, {
        zip: Buffer.alloc(MAX_PACKAGE_BYTES + 1, 0x41),
        csrfToken: login.csrfToken,
      });

      expect([200, 413]).toContain(response.statusCode);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(response.body).toContain("PACKAGE_TOO_LARGE");
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expect(header(response, "location")).toBeUndefined();
      expect(findCookie(response, FLASH_COOKIE)).toBeUndefined();
      expect(world.gateway.uploadCalls).toEqual([]);
      expect(world.deliverablesRepository.all()).toEqual([]);
      expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
      expect((await world.orders.get(order.id))?.state).toBe("in_progress");
      expect(tempEntries(world.tempDir)).toEqual([]);
    },
    30_000,
  );

  it("rejects an invalid package at the HTTP seam with PACKAGE_INVALID, Persian copy, temporary cleanup, and no side effects", async () => {
    const order = makeStateOrder("in_progress", {
      id: "upload-invalid",
      readyAt: null,
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    const ordersBefore = world.ordersRepository.snapshot();

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      entries: validPackageEntries({ omit: ["slides.html"] }),
      csrfToken: login.csrfToken,
    });

    expect([200, 400, 422]).toContain(response.statusCode);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toContain("PACKAGE_INVALID");
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(response.body).toContain(order.title!);
    expect(header(response, "location")).toBeUndefined();
    expect(findCookie(response, FLASH_COOKIE)).toBeUndefined();
    expect(world.gateway.uploadCalls).toEqual([]);
    expect(world.deliverablesRepository.all()).toEqual([]);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  it("re-renders a Persian error and leaves no metadata or state change when Telegram relay fails", async () => {
    const order = makeStateOrder("in_progress", {
      id: "upload-relay-failure",
      readyAt: null,
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    world.gateway.sendDocumentError = new Error("Telegram is unavailable");
    const ordersBefore = world.ordersRepository.snapshot();

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      csrfToken: login.csrfToken,
    });

    expect([200, 502]).toContain(response.statusCode);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(response.body).toContain(order.title!);
    expect(header(response, "location")).toBeUndefined();
    expect(findCookie(response, FLASH_COOKIE)).toBeUndefined();
    expect(world.gateway.uploadCalls).toHaveLength(1);
    expect(world.gateway.documents).toEqual([]);
    expect(world.deliverablesRepository.all()).toEqual([]);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect((await world.orders.get(order.id))?.state).toBe("in_progress");
    expect(tempEntries(world.tempDir)).toEqual([]);
  });

  for (const state of ["draft", "awaiting_acceptance", "delivered", "cancelled"] as const) {
    it(`rejects upload for a ${state} Order with a Persian explanation and no metadata or state change`, async () => {
      const order = makeStateOrder(state, {
        id: `upload-stale-${state}`,
        readyAt: state === "delivered" ? new Date("2026-06-10T09:00:00.000Z") : null,
      });
      const { world, login } = await loggedInWorld({
        initialNow: NOW,
        orders: [order],
      });
      const ordersBefore = world.ordersRepository.snapshot();

      const response = await postUpload(world, login.rawSessionToken, order.id, {
        csrfToken: login.csrfToken,
      });

      expect(response.statusCode).toBe(200);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expect(response.body).toContain(order.title!);
      expect(header(response, "location")).toBeUndefined();
      expect(findCookie(response, FLASH_COOKIE)).toBeUndefined();
      expect(world.deliverablesRepository.all()).toEqual([]);
      expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
      expect((await world.orders.get(order.id))?.state).toBe(state);
      expect(world.gateway.uploadCalls.length).toBeLessThanOrEqual(1);
      expect(world.gateway.deletedMessages).toEqual([]);
      expect(tempEntries(world.tempDir)).toEqual([]);
    });
  }

  it("rolls back Deliverable version registration when the guarded readiness transition fails in the upload transaction", async () => {
    const order = makeStateOrder("in_progress", {
      id: "upload-rollback",
      readyAt: null,
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    const ordersBefore = world.ordersRepository.snapshot();
    world.ordersRepository.failNextUpdateWith = new DomainError(
      "INVALID_STATE_TRANSITION",
      "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
    );

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      csrfToken: login.csrfToken,
    });

    expect(response.statusCode).toBe(200);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(response.body).toContain(order.title!);
    expect(header(response, "location")).toBeUndefined();
    expect(findCookie(response, FLASH_COOKIE)).toBeUndefined();
    expect(world.deliverablesRepository.all()).toEqual([]);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect((await world.orders.get(order.id))?.state).toBe("in_progress");
    expect((await world.orders.get(order.id))?.readyAt).toBeNull();
    expect(world.gateway.uploadCalls).toHaveLength(1);
    expect(world.gateway.documents.length).toBeLessThanOrEqual(1);
    expect(world.gateway.deletedMessages).toEqual([]);
    expect(tempEntries(world.tempDir)).toEqual([]);
  });
});
