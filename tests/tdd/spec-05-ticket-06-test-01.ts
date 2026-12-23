import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  CONFIRMED_AT,
  CUSTOMER_CHAT,
  DELIVERY_CHAT_ID,
  FLASH_COOKIE,
  NOW,
  PACKAGE_FILE_NAME,
  READY_TIME,
  TURNAROUND_MS,
  buildZip,
  cleanupCreatedTempDirs,
  createInRevisionWorld,
  deliveryJobsFor,
  postUpload,
  stateSnapshot,
  tempEntries,
  validPackageEntries,
} from "./spec-05-ticket-06-harness";
import {
  authRefusal,
  cookieValue,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
} from "./spec-03-ticket-02-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-05-ticket-06 Revision fulfilment upload form and HTTP security", () => {
  it("keeps the Manager multipart package upload form on an In Revision Order detail page", async () => {
    const { world, order } = await createInRevisionWorld("revision-upload-form");
    const login = await loginViaHttp(world as any);

    const page = await getWithSession(
      world.app,
      `/manager/orders/${order.id}`,
      login.rawSessionToken,
    );

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(`/manager/orders/${order.id}/deliverable`);
    expect(page.body).toMatch(/method=["']post["']/i);
    expect(page.body).toMatch(/enctype=["']multipart\/form-data["']/i);
    expect(page.body).toMatch(/name=["']package["']/);
    expect(page.body).toMatch(/type=["']file["']/);
    expect(page.body).toContain(login.csrfToken);
    expect(page.body).toMatch(/[\u0600-\u06FF]/);
  });

  it("requires a Manager session and CSRF token for a Revision fulfilment upload with no state change", async () => {
    const { world, order, request } = await createInRevisionWorld("revision-upload-security");
    const login = await loginViaHttp(world as any);
    const before = stateSnapshot(world);

    const unauth = await postUpload(world, null, order.id, {
      zip: buildZip(validPackageEntries()),
      csrfToken: login.csrfToken,
    });
    expect(authRefusal(unauth)).toMatch(/redirect|refused/);
    expect(stateSnapshot(world)).toEqual(before);

    const missing = await postUpload(world, login.rawSessionToken, order.id, {
      zip: buildZip(validPackageEntries()),
    });
    expect([400, 403]).toContain(missing.statusCode);
    expect(String(missing.body)).toMatch(/[\u0600-\u06FF]/);
    expect(stateSnapshot(world)).toEqual(before);

    const wrong = await postUpload(world, login.rawSessionToken, order.id, {
      zip: buildZip(validPackageEntries()),
      csrfToken: "wrong-csrf-token",
    });
    expect([400, 403]).toContain(wrong.statusCode);
    expect(String(wrong.body)).toMatch(/[\u0600-\u06FF]/);
    expect(stateSnapshot(world)).toEqual(before);

    expect(world.gateway.uploadCalls).toEqual([]);
    expect((await world.deliverables.listVersions(order.id)).map((v: any) => v.version)).toEqual([1]);
    expect(await world.revisions.get(request.id)).toMatchObject({
      status: "confirmed",
      fulfilledAt: null,
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
  });
});

describe("spec-05-ticket-06 successful Revision fulfilment upload over HTTP", () => {
  it("fulfils the Revision in one flow with 303 redirect, Persian flash, relay, cleanup, linked version, fulfilled request, Delivered Order, and package send job", async () => {
    const { world, order, request, original } = await createInRevisionWorld("revision-http-success");
    const login = await loginViaHttp(world as any);
    const zipBytes = buildZip(
      validPackageEntries({
        extra: [{ name: "revision-note.txt", data: "revised package" }],
      }),
    );

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      zip: zipBytes,
      csrfToken: login.csrfToken,
    });

    expect(response.statusCode).toBe(303);
    const location = header(response, "location");
    expect(location).toBeTruthy();
    expect(new URL(String(location), "http://localhost").pathname).toBe(
      `/manager/orders/${order.id}`,
    );
    const flashLine = findCookie(response, FLASH_COOKIE);
    expect(flashLine).toBeTruthy();
    expect(decodeURIComponent(cookieValue(flashLine))).toMatch(/[\u0600-\u06FF]/);

    expect(world.gateway.uploadCalls).toHaveLength(1);
    const uploadCall = world.gateway.uploadCalls[0];
    expect(uploadCall.chatId).toBe(world.config.telegramDeliveryChatId);
    expect(uploadCall.chatId).toBe(DELIVERY_CHAT_ID);
    expect(uploadCall.fileName).toBe(PACKAGE_FILE_NAME);
    expect(existsSync(uploadCall.uploadPath)).toBe(false);
    expect(tempEntries(world.tempDir)).toEqual([]);
    expect(world.gateway.deletedMessages).toEqual([]);

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versions[0]).toEqual(original);
    const deliveredRef = world.gateway.documents.at(-1);
    expect(deliveredRef).toBeTruthy();
    expect(versions[1]).toMatchObject({
      id: expect.any(String),
      orderId: order.id,
      version: 2,
      revisionRequestId: request.id,
      fileName: PACKAGE_FILE_NAME,
      telegramChatId: world.config.telegramDeliveryChatId,
      telegramMessageId: deliveredRef.messageId,
      telegramFileId: deliveredRef.fileId,
      telegramFileUniqueId: deliveredRef.fileUniqueId,
      fileSizeBytes: zipBytes.length,
      uploadedAt: NOW,
      deliveredAt: NOW,
    });

    const fulfilled = await world.revisions.get(request.id);
    expect(fulfilled).toMatchObject({
      id: request.id,
      orderId: order.id,
      status: "fulfilled",
      fulfilledAt: NOW,
      chargeKind: "free",
      confirmedAt: CONFIRMED_AT,
      turnaroundDeadlineAt: new Date(CONFIRMED_AT.getTime() + TURNAROUND_MS),
    });
    expect((await world.orders.get(order.id))?.state).toBe("delivered");

    const jobs = deliveryJobsFor(world, order.id, 2);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "telegram.send_document",
      dedupeKey: `deliver:${order.id}:2`,
      runAt: NOW,
      status: "pending",
    });
    expect(world.gateway.referenceCalls).toEqual([]);
    expect(await world.deliverables.firstDeliveredAt(order.id)).toEqual(READY_TIME);
    expect(CUSTOMER_CHAT).toBeTruthy();
  });
});
