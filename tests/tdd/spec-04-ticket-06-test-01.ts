import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildZip,
  cleanupCreatedTempDirs,
  cookieValue,
  deliverablePath,
  findCookie,
  FLASH_COOKIE,
  header,
  loggedInWorld,
  makeInvoice,
  makeStateOrder,
  NOW,
  openOrderDetail,
  PACKAGE_FILE_NAME,
  READY_TIME,
  seedDeliverable,
  submitPackageUpload,
  tempEntries,
  validPackageEntries,
} from "./spec-04-ticket-06-harness";

afterEach(cleanupCreatedTempDirs);

describe("spec-04-ticket-06 replacement upload while Awaiting Final Payment", () => {
  it("keeps the Manager multipart package upload form on an Awaiting Final Payment Order detail page", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "replace-form-awaiting",
      readyAt: new Date("2026-06-14T09:00:00.000Z"),
      deadlineAt: new Date("2026-06-25T09:00:00.000Z"),
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });

    const page = await openOrderDetail(world, login.rawSessionToken, order.id);

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(deliverablePath(order.id));
    expect(page.body).toMatch(/method=["']post["']/i);
    expect(page.body).toMatch(/enctype=["']multipart\/form-data["']/i);
    expect(page.body).toMatch(/name=["']package["']/);
    expect(page.body).toMatch(/type=["']file["']/);
    expect(page.body).toContain(login.csrfToken);
    expect(page.body).toMatch(/[\u0600-\u06FF]/);
  });

  it("appends the next unreleased Deliverable version for a valid replacement upload, preserving older versions, Order state, Deadline, and ready notices", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "replace-valid-http",
      readyAt: new Date("2026-06-14T09:00:00.000Z"),
      deadlineAt: new Date("2026-06-25T09:00:00.000Z"),
    });
    const invoice = makeInvoice(order.id, {
      id: "invoice-replace-valid-http-final",
      amountStars: order.finalPaymentStars,
      payload: "os:invoice:invoice-replace-valid-http-final",
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [invoice],
    });
    const originalVersion = await seedDeliverable(world, order.id, 1, {
      id: "deliverable-replace-valid-v1",
      telegramMessageId: 101,
      telegramFileId: "old-v1-file",
      telegramFileUniqueId: "old-v1-unique",
      fileSizeBytes: 1111,
      uploadedAt: READY_TIME,
      deliveredAt: null,
    });

    const zipBytes = buildZip(
      validPackageEntries({
        extra: [{ name: "replacement-note.txt", data: "replacement package" }],
      }),
    );
    const before = {
      orders: world.ordersRepository.snapshot(),
      payments: world.paymentsRepository.snapshot(),
      deliverables: world.deliverablesRepository.snapshot(),
      scheduler: world.scheduler.snapshot(),
      conversations: world.conversations.snapshot(),
      messages: world.gateway.messages.length,
      scheduleCalls: world.scheduler.scheduleCalls,
    };

    const response = await submitPackageUpload(
      world,
      login.rawSessionToken,
      order.id,
      {
        zip: zipBytes,
        csrfToken: login.csrfToken,
      },
    );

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
    expect(uploadCall.fileName).toBe(PACKAGE_FILE_NAME);
    expect(existsSync(uploadCall.uploadPath)).toBe(false);
    expect(tempEntries(world.tempDir)).toEqual([]);
    expect(world.gateway.deletedMessages).toEqual([]);

    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 2]);
    expect(versions[0]).toEqual(originalVersion);

    const deliveredRef = world.gateway.documents.at(-1);
    expect(versions[1]).toMatchObject({
      id: expect.any(String),
      orderId: order.id,
      version: 2,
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

    expect(world.ordersRepository.snapshot()).toEqual(before.orders);
    expect(world.paymentsRepository.snapshot()).toEqual(before.payments);
    expect(world.scheduler.snapshot()).toEqual(before.scheduler);
    expect(world.scheduler.scheduleCalls).toBe(before.scheduleCalls);
    expect(world.conversations.snapshot()).toEqual(before.conversations);
    expect(world.gateway.messages).toHaveLength(before.messages);
    expect(await world.orders.get(order.id)).toEqual(order);
  });

  it("numbers a replacement version as the maximum existing version plus one", async () => {
    const order = makeStateOrder("awaiting_final_payment", {
      id: "replace-max-plus-one",
      customerPhone: "+989120006101",
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    const first = await seedDeliverable(world, order.id, 1, {
      id: "replace-gap-v1",
      deliveredAt: null,
    });
    const third = await seedDeliverable(world, order.id, 3, {
      id: "replace-gap-v3",
      deliveredAt: null,
    });

    const response = await submitPackageUpload(
      world,
      login.rawSessionToken,
      order.id,
      {
        zip: buildZip(validPackageEntries()),
        csrfToken: login.csrfToken,
      },
    );

    expect(response.statusCode).toBe(303);
    const versions = await world.deliverables.listVersions(order.id);
    expect(versions.map((version: any) => version.version)).toEqual([1, 3, 4]);
    expect(versions.find((version: any) => version.id === first.id)).toEqual(first);
    expect(versions.find((version: any) => version.id === third.id)).toEqual(third);
    expect(versions.find((version: any) => version.version === 4)).toMatchObject({
      deliveredAt: null,
      uploadedAt: NOW,
    });
    expect(await world.orders.get(order.id)).toEqual(order);
  });
});
