import { afterEach, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import {
  FLASH_COOKIE,
  NOW,
  PACKAGE_FILE_NAME,
  SESSION_COOKIE,
  assertUploadPathIsBounded,
  buildZip,
  cleanupCreatedTempDirs,
  cookieValue,
  deliverablePath,
  findCookie,
  getOrderDetail,
  header,
  loggedInWorld,
  makeStateOrder,
  postUpload,
  tempEntries,
  validPackageEntries,
} from "./spec-04-ticket-01-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-01 Manager upload form and first Deliverable upload", () => {
  it("shows a multipart package upload form with the session CSRF token on an In Progress Order detail page", async () => {
    const order = makeStateOrder("in_progress", { id: "upload-form-order" });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });

    const page = await getOrderDetail(world, login.rawSessionToken, order.id);

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(deliverablePath(order.id));
    expect(page.body).toMatch(/method=["']post["']/i);
    expect(page.body).toMatch(/enctype=["']multipart\/form-data["']/i);
    expect(page.body).toMatch(/name=["']package["']/);
    expect(page.body).toMatch(/type=["']file["']/);
    expect(page.body).toContain(login.csrfToken);
    expect(page.body).toMatch(/[\u0600-\u06FF]/);
  });

  it("streams a valid package to a random TEMP_DIR file, relays it to the delivery chat, registers version 1, transitions to Awaiting Final Payment, redirects 303 with a Persian flash, and deletes temporary bytes", async () => {
    const order = makeStateOrder("in_progress", {
      id: "upload-success",
      readyAt: null,
      deadlineAt: new Date("2026-06-20T09:00:00.000Z"),
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    const zipBytes = buildZip(
      validPackageEntries({
        extra: [{ name: "extra.txt", data: "ignored by validation" }],
      }),
    );

    const response = await postUpload(world, login.rawSessionToken, order.id, {
      zip: zipBytes,
      csrfToken: login.csrfToken,
    });

    expect(response.statusCode).toBe(303);
    const location = header(response, "location");
    expect(location).toBeTruthy();
    expect(new URL(location!, "http://localhost").pathname).toBe(
      `/manager/orders/${order.id}`,
    );
    const flashLine = findCookie(response, FLASH_COOKIE);
    expect(flashLine).toBeTruthy();
    expect(flashLine).toMatch(/HttpOnly/i);
    expect(flashLine).toMatch(/Secure/i);
    expect(flashLine).toMatch(/SameSite=Lax/i);
    expect(flashLine).toMatch(/Path=\//);
    const flashText = decodeURIComponent(cookieValue(flashLine));
    expect(flashText).toMatch(/[\u0600-\u06FF]/);
    expect(flashText.length).toBeGreaterThan(0);

    expect(world.gateway.uploadCalls).toHaveLength(1);
    const uploadCall = world.gateway.uploadCalls[0];
    expect(uploadCall.chatId).toBe(world.config.telegramDeliveryChatId);
    expect(uploadCall.fileName).toBe(PACKAGE_FILE_NAME);
    assertUploadPathIsBounded(world.tempDir, uploadCall.uploadPath);
    expect(existsSync(uploadCall.uploadPath)).toBe(false);
    expect(tempEntries(world.tempDir)).toEqual([]);

    const versions = world.deliverablesRepository.all();
    expect(versions).toHaveLength(1);
    const version = versions[0];
    const deliveredRef = world.gateway.documents[0];
    expect(version).toMatchObject({
      id: expect.any(String),
      orderId: order.id,
      version: 1,
      revisionRequestId: null,
      fileName: PACKAGE_FILE_NAME,
      telegramChatId: world.config.telegramDeliveryChatId,
      telegramMessageId: deliveredRef.messageId,
      telegramFileId: deliveredRef.fileId,
      telegramFileUniqueId: deliveredRef.fileUniqueId,
      fileSizeBytes: zipBytes.length,
      uploadedAt: NOW,
      deliveredAt: null,
    });
    for (const value of Object.values(version)) {
      expect(value instanceof Uint8Array || Buffer.isBuffer(value)).toBe(false);
    }
    expect(world.gateway.deletedMessages).toEqual([]);

    const updatedOrder = await world.orders.get(order.id);
    expect(updatedOrder).toMatchObject({
      id: order.id,
      state: "awaiting_final_payment",
      readyAt: NOW,
      updatedAt: NOW,
      acceptedAt: order.acceptedAt,
      deadlineAt: order.deadlineAt,
      title: order.title,
    });
    expect(world.ordersRepository.snapshot().get(order.id)).toEqual(updatedOrder);

    const follow = await getOrderDetail(world, login.rawSessionToken, order.id, {
      cookie: `${SESSION_COOKIE}=${login.rawSessionToken}; ${FLASH_COOKIE}=${cookieValue(flashLine)}`,
    });
    expect(follow.statusCode).toBe(200);
    expect(follow.body).toContain(flashText);
  });
});
