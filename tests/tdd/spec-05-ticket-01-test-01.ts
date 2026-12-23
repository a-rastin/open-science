
import { describe, expect, it } from "vitest";
import {
  NOW,
  READY_TIME,
  createWorld,
  expectDomainCode,
  expectPersianError,
  makeDocx,
  makeStateOrder,
  seedDeliverable,
} from "./spec-05-ticket-01-harness";

function deliveredOrder(id: string) {
  return makeStateOrder("delivered", {
    id,
    readyAt: READY_TIME,
    title: `سفارش ${id}`,
  });
}

async function deliveredWorld(id: string) {
  const order = deliveredOrder(id);
  const world = createWorld({ initialNow: NOW, orders: [order] });
  await seedDeliverable(world, order.id, 1, { deliveredAt: READY_TIME });
  return { world, order };
}

describe("spec-05-ticket-01 revision content validation and metadata", () => {
  it("creates a Submitted Revision Request from free text only", async () => {
    const { world, order } = await deliveredWorld("rev-text-only");
    const text = "لطفاً عنوان فصل دوم را کوتاه‌تر کنید.";

    const request = await world.revisions.submit(order.id, { text });

    expect(request).toMatchObject({
      id: expect.any(String),
      orderId: order.id,
      status: "submitted",
      contentText: text,
      docxFileId: null,
      docxFileUniqueId: null,
      docxFileName: null,
      docxFileSize: null,
      docxUpdatedAt: null,
      feeRequired: false,
      chargeKind: null,
      confirmedAt: null,
      fulfilledAt: null,
      withdrawnAt: null,
      turnaroundDeadlineAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(await world.revisions.get(request.id)).toEqual(request);
    expect(await world.revisions.findActiveForOrder(order.id)).toEqual(request);
  });

  it("creates a Submitted Revision Request from one .docx document only with stored Telegram metadata", async () => {
    const { world, order } = await deliveredWorld("rev-docx-only");
    const docx = makeDocx({
      fileId: "tg-docx-file-1",
      fileUniqueId: "tg-docx-unique-1",
      fileName: "Comments.DOCX",
      fileSize: 12345,
    });

    const request = await world.revisions.submit(order.id, { docx });

    expect(request).toMatchObject({
      orderId: order.id,
      status: "submitted",
      contentText: null,
      docxFileId: "tg-docx-file-1",
      docxFileUniqueId: "tg-docx-unique-1",
      docxFileName: "Comments.DOCX",
      docxFileSize: 12345,
      docxUpdatedAt: NOW,
      feeRequired: false,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it("creates a Submitted Revision Request from both free text and one .docx", async () => {
    const { world, order } = await deliveredWorld("rev-both");
    const docx = makeDocx({
      fileId: "tg-docx-both",
      fileUniqueId: "tg-docx-both-unique",
      fileName: "changes.docx",
      fileSize: 777,
    });

    const request = await world.revisions.submit(order.id, {
      text: "لطفاً منابع را تکمیل کنید.",
      docx,
    });

    expect(request).toMatchObject({
      status: "submitted",
      contentText: "لطفاً منابع را تکمیل کنید.",
      docxFileId: "tg-docx-both",
      docxFileUniqueId: "tg-docx-both-unique",
      docxFileName: "changes.docx",
      docxFileSize: 777,
      docxUpdatedAt: NOW,
    });
  });

  it("rejects empty submissions with a Persian reason and creates no request", async () => {
    const { world, order } = await deliveredWorld("rev-empty");

    for (const content of [
      {},
      { text: "   " },
      { text: null, docx: null },
    ]) {
      await expectPersianError(world.revisions.submit(order.id, content));
      expect(await world.revisions.listForDashboard()).toEqual([]);
      expect(world.revisionsRepository.allRequests()).toEqual([]);
    }
  });

  it("accepts 4096 characters and rejects 4097 with Persian copy suggesting .docx", async () => {
    const orderA = deliveredOrder("rev-text-boundary-ok");
    const orderB = deliveredOrder("rev-text-boundary-over");
    const world = createWorld({ initialNow: NOW, orders: [orderA, orderB] });
    await seedDeliverable(world, orderA.id, 1, { deliveredAt: READY_TIME });
    await seedDeliverable(world, orderB.id, 1, { deliveredAt: READY_TIME });
    const accepted = "ا".repeat(4096);
    const rejected = "ب".repeat(4097);

    const request = await world.revisions.submit(orderA.id, { text: accepted });
    expect(request.contentText).toHaveLength(4096);

    const error = await expectPersianError(
      world.revisions.submit(orderB.id, { text: rejected }),
    );
    expect(error.message).toMatch(/docx/i);
    expect(await world.revisions.findActiveForOrder(orderB.id)).toBeNull();
  });

  it("rejects non-.docx, empty-file, and empty-name documents with DOCX_INVALID and Persian copy", async () => {
    const { world, order } = await deliveredWorld("rev-docx-invalid");

    await expectDomainCode(
      world.revisions.submit(order.id, {
        docx: makeDocx({ fileName: "revisions.pdf", fileUniqueId: "u-pdf" }),
      }),
      "DOCX_INVALID",
    );
    await expectDomainCode(
      world.revisions.submit(order.id, {
        docx: makeDocx({ fileName: "revisions", fileUniqueId: "u-noext" }),
      }),
      "DOCX_INVALID",
    );
    await expectDomainCode(
      world.revisions.submit(order.id, {
        docx: makeDocx({
          fileName: "empty.docx",
          fileUniqueId: "u-empty",
          fileSize: 0,
        }),
      }),
      "DOCX_INVALID",
    );
    await expectDomainCode(
      world.revisions.submit(order.id, {
        docx: makeDocx({
          fileName: "",
          fileUniqueId: "u-noname",
          fileSize: 10,
        }),
      }),
      "DOCX_INVALID",
    );
    expect(await world.revisions.findActiveForOrder(order.id)).toBeNull();

    const accepted = await world.revisions.submit(order.id, {
      docx: makeDocx({
        fileName: "Revisions.DoCx",
        fileUniqueId: "u-case-ok",
        fileId: "f-case-ok",
      }),
    });
    expect(accepted.docxFileName).toBe("Revisions.DoCx");
  });
});
