import { describe, expect, it } from "vitest";
import {
  CONFIRM_TIME,
  NOW,
  READY_TIME,
  SESSION_COOKIE,
  TURNAROUND_MS,
  authRefusal,
  confirmRevisionPath,
  cookieValue,
  createDeliveredWorld,
  deadlineJobsFor,
  expectPersianText,
  findCookie,
  getEntitlement,
  loginViaHttp,
  loggedInWorld,
  makeRevisionWithStatus,
  makeStateOrder,
  postConfirmRevision,
  postForm,
  reloadRequest,
  seedRevision,
  snapshotWorld,
  submitRevision,
} from "./spec-05-ticket-05-harness";
import { header } from "./spec-03-ticket-02-harness";

describe("spec-05-ticket-05 confirmation HTTP security", () => {
  it("requires a Manager session for POST confirm and leaves state unchanged", async () => {
    const { world, order } = await createDeliveredWorld("http-confirm-unauth");
    const request = await submitRevision(world, order.id);
    const before = snapshotWorld(world);

    const response = await postForm(
      world.app,
      confirmRevisionPath(request.id),
      { csrf_token: "any" },
    );

    expect(authRefusal(response)).toMatch(/redirect|refused/);
    expect(snapshotWorld(world)).toEqual(before);
  });

  it("rejects missing and mismatched CSRF tokens with a Persian error and no side effects", async () => {
    const { world, order } = await createDeliveredWorld("http-confirm-csrf");
    const request = await submitRevision(world, order.id);
    const login = await loginViaHttp(world as any);
    const before = snapshotWorld(world);

    const missing = await postConfirmRevision(
      world,
      login.rawSessionToken,
      request.id,
    );
    expect([400, 403]).toContain(missing.statusCode);
    expect(missing.body).toMatch(/[\u0600-\u06FF]/);
    expect(missing.body).toMatch(/امنیتی/);
    expect(snapshotWorld(world)).toEqual(before);

    const wrong = await postConfirmRevision(
      world,
      login.rawSessionToken,
      request.id,
      "wrong-csrf-token",
    );
    expect([400, 403]).toContain(wrong.statusCode);
    expect(wrong.body).toMatch(/[\u0600-\u06FF]/);
    expect(wrong.body).toMatch(/امنیتی/);
    expect(snapshotWorld(world)).toEqual(before);
  });
});

describe("spec-05-ticket-05 confirmation HTTP redirect-after-post", () => {
  it("confirms a Submitted request through a CSRF-protected form POST and redirects with a Persian flash", async () => {
    const { world, order } = await createDeliveredWorld("http-confirm-success");
    const request = await submitRevision(world, order.id);
    const login = await loginViaHttp(world as any);
    const confirmedAt = new Date(request.createdAt.getTime() + 60_000);
    world.clock.set(confirmedAt);

    const response = await postConfirmRevision(
      world,
      login.rawSessionToken,
      request.id,
      login.csrfToken,
    );

    expect(response.statusCode).toBe(303);
    const location = header(response, "location");
    expect(location).toBeTruthy();
    const pathname = new URL(String(location), "http://localhost").pathname;
    expect(pathname.startsWith("/manager/")).toBe(true);
    expect(pathname).not.toBe("/manager/login");

    const flashLine = findCookie(response, "os_manager_flash");
    if (flashLine) {
      expectPersianText(decodeURIComponent(cookieValue(flashLine)));
    }

    expect(await reloadRequest(world, request.id)).toMatchObject({
      id: request.id,
      status: "confirmed",
      chargeKind: "free",
      confirmedAt,
      turnaroundDeadlineAt: new Date(confirmedAt.getTime() + TURNAROUND_MS),
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect((await getEntitlement(world, order.id))?.freeRevisionSpentAt).toEqual(
      confirmedAt,
    );
    expect(deadlineJobsFor(world, request.id)).toHaveLength(1);
    expect(SESSION_COOKIE).toBeTruthy();
    expect(CONFIRM_TIME).toBeInstanceOf(Date);
  });
});

describe("spec-05-ticket-05 stale confirmation actions", () => {
  for (const status of ["confirmed", "fulfilled", "withdrawn"] as const) {
    it(`rejects confirming a ${status} request with a Persian explanation and no side effects`, async () => {
      const order = makeStateOrder("delivered", {
        id: `http-stale-${status}`,
        readyAt: READY_TIME,
      });
      const { world, login } = await loggedInWorld({
        initialNow: NOW,
        orders: [order],
      });
      const request = makeRevisionWithStatus(order.id, status, {
        id: `revision-stale-${status}`,
        contentText: "درخواست قدیمی",
      });
      seedRevision(world, request);
      const before = snapshotWorld(world);

      const response = await postConfirmRevision(
        world,
        login.rawSessionToken,
        request.id,
        login.csrfToken,
      );

      expect([303, 404]).not.toContain(response.statusCode);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expect(response.body).toMatch(/بازنگری|وضعیت/);
      expect(snapshotWorld(world)).toEqual(before);
      expect((await reloadRequest(world, request.id))?.status).toBe(status);
    });
  }

  it("explains a missing Revision Request in Persian without side effects", async () => {
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [],
    });
    const before = snapshotWorld(world);

    const response = await postConfirmRevision(
      world,
      login.rawSessionToken,
      "revision-does-not-exist",
      login.csrfToken,
    );

    expect(response.statusCode).not.toBe(303);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(response.body).toMatch(/بازنگری|تأیید/);
    expect(snapshotWorld(world)).toEqual(before);
  });
});
