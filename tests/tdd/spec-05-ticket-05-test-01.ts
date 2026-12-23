import { describe, expect, it } from "vitest";
import {
  LATER,
  NOW,
  READY_TIME,
  TURNAROUND_MS,
  authRefusal,
  createDashboardWorld,
  getRevisionsPage,
  getWithSession,
  jalali,
  loginViaHttp,
  loggedInWorld,
  makeRevisionWithStatus,
  makeStateOrder,
  seedRevision,
} from "./spec-05-ticket-05-harness";

function seedQueueWorld(initialNow = NOW) {
  const submittedOrder = makeStateOrder("delivered", {
    id: "queue-submitted",
    readyAt: READY_TIME,
    title: "سفارش درخواست ثبت‌شده",
  });
  const confirmedOrder = makeStateOrder("in_revision", {
    id: "queue-confirmed",
    readyAt: READY_TIME,
    title: "سفارش بازنگری تأییدشده",
  });
  const fulfilledOrder = makeStateOrder("delivered", {
    id: "queue-fulfilled",
    readyAt: READY_TIME,
    title: "سفارش بازنگری انجام‌شده",
  });
  const withdrawnOrder = makeStateOrder("delivered", {
    id: "queue-withdrawn",
    readyAt: READY_TIME,
    title: "سفارش بازنگری پس‌گرفته‌شده",
  });
  const feeOrder = makeStateOrder("delivered", {
    id: "queue-fee",
    readyAt: READY_TIME,
    title: "سفارش هزینه بازنگری",
  });
  const world = createDashboardWorld({
    initialNow,
    orders: [
      submittedOrder,
      confirmedOrder,
      fulfilledOrder,
      withdrawnOrder,
      feeOrder,
    ],
  });
  seedRevision(
    world,
    makeRevisionWithStatus(submittedOrder.id, "submitted", {
      id: "revision-queue-submitted",
      contentText: "بازنگری روش تحقیق",
      feeRequired: false,
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
  const confirmedDeadline = new Date(NOW.getTime() + TURNAROUND_MS);
  seedRevision(
    world,
    makeRevisionWithStatus(confirmedOrder.id, "confirmed", {
      id: "revision-queue-confirmed",
      contentText: null,
      docxFileId: "docx-file-queue",
      docxFileUniqueId: "docx-unique-queue",
      docxFileName: "comments.docx",
      docxFileSize: 2048,
      docxUpdatedAt: NOW,
      feeRequired: false,
      chargeKind: "free",
      confirmedAt: NOW,
      turnaroundDeadlineAt: confirmedDeadline,
    }),
  );
  seedRevision(
    world,
    makeRevisionWithStatus(fulfilledOrder.id, "fulfilled", {
      id: "revision-queue-fulfilled",
      contentText: "بازنگری انجام‌شده",
      confirmedAt: NOW,
      fulfilledAt: LATER,
    }),
  );
  seedRevision(
    world,
    makeRevisionWithStatus(withdrawnOrder.id, "withdrawn", {
      id: "revision-queue-withdrawn",
      contentText: "بازنگری پس‌گرفته‌شده",
      withdrawnAt: LATER,
    }),
  );
  seedRevision(
    world,
    makeRevisionWithStatus(feeOrder.id, "submitted", {
      id: "revision-queue-fee",
      contentText: "اصلاح نتیجه‌گیری",
      feeRequired: true,
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
  return {
    world,
    submittedOrder,
    confirmedOrder,
    fulfilledOrder,
    withdrawnOrder,
    feeOrder,
    confirmedDeadline,
  };
}

describe("spec-05-ticket-05 Manager revisions queue", () => {
  it("lists only Submitted and Confirmed requests with Order links, content indicators, fee state, and turnaround information", async () => {
    const {
      world,
      submittedOrder,
      confirmedOrder,
      fulfilledOrder,
      withdrawnOrder,
      feeOrder,
      confirmedDeadline,
    } = seedQueueWorld();
    const login = await loginViaHttp(world as any);

    const response = await getRevisionsPage(world, login.rawSessionToken);

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("/manager/orders/queue-submitted");
    expect(response.body).toContain("/manager/orders/queue-confirmed");
    expect(response.body).toContain("/manager/orders/queue-fee");
    expect(response.body).not.toContain("/manager/orders/queue-fulfilled");
    expect(response.body).not.toContain("/manager/orders/queue-withdrawn");
    expect(response.body).toContain("ثبت‌شده");
    expect(response.body).toContain("تأییدشده");
    expect(response.body).toMatch(/متن/);
    expect(response.body).toMatch(/docx/i);
    expect(response.body).toContain("رایگان");
    expect(response.body).toContain("هزینه");
    expect(response.body).toContain(jalali(confirmedDeadline));
    expect(response.body).toMatch(/مهلت|زمان|بازنگری/);
    expect(submittedOrder.id).toBeTruthy();
    expect(confirmedOrder.id).toBeTruthy();
    expect(feeOrder.id).toBeTruthy();
  });

  it("requires a Manager session for the revisions queue", async () => {
    const { world } = seedQueueWorld();

    const response = await getWithSession(world.app, "/manager/revisions", "");

    expect(authRefusal(response)).toMatch(/redirect|refused/);
  });
});

describe("spec-05-ticket-05 Manager Order detail Revision Requests", () => {
  it("shows all Revision Requests with text, .docx metadata, charge kind, and exact Persian status labels", async () => {
    const order = makeStateOrder("delivered", {
      id: "detail-revisions",
      readyAt: READY_TIME,
      title: "سفارش جزئیات بازنگری",
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    seedRevision(
      world,
      makeRevisionWithStatus(order.id, "submitted", {
        id: "detail-submitted",
        contentText: "متن بازنگری ارسالی",
        feeRequired: false,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
    seedRevision(
      world,
      makeRevisionWithStatus(order.id, "confirmed", {
        id: "detail-confirmed",
        contentText: null,
        docxFileId: "docx-file-confirmed",
        docxFileUniqueId: "docx-unique-confirmed",
        docxFileName: "first-notes.docx",
        docxFileSize: 2048,
        docxUpdatedAt: NOW,
        feeRequired: false,
        chargeKind: "free",
        confirmedAt: NOW,
      }),
    );
    seedRevision(
      world,
      makeRevisionWithStatus(order.id, "fulfilled", {
        id: "detail-fulfilled",
        contentText: "بازنگری انجام شد",
        docxFileId: "docx-file-fulfilled",
        docxFileUniqueId: "docx-unique-fulfilled",
        docxFileName: "final-notes.docx",
        docxFileSize: 4096,
        docxUpdatedAt: LATER,
        feeRequired: true,
        chargeKind: "fee",
        confirmedAt: NOW,
        fulfilledAt: LATER,
      }),
    );
    seedRevision(
      world,
      makeRevisionWithStatus(order.id, "withdrawn", {
        id: "detail-withdrawn",
        contentText: "درخواست پس گرفته شد",
        feeRequired: false,
        withdrawnAt: LATER,
      }),
    );

    const response = await getWithSession(
      world.app,
      `/manager/orders/${order.id}`,
      login.rawSessionToken,
    );

    expect(response.statusCode).toBe(200);
    for (const label of ["ثبت‌شده", "تأییدشده", "انجام‌شده", "پس‌گرفته‌شده"]) {
      expect(response.body).toContain(label);
    }
    expect(response.body).toContain("متن بازنگری ارسالی");
    expect(response.body).toContain("بازنگری انجام شد");
    expect(response.body).toContain("درخواست پس گرفته شد");
    expect(response.body).toContain("first-notes.docx");
    expect(response.body).toContain("final-notes.docx");
    expect(response.body).toMatch(/2048|۲۰۴۸/);
    expect(response.body).toMatch(/4096|۴۰۹۶/);
    expect(response.body).toMatch(/رایگان|free/i);
    expect(response.body).toMatch(/هزینه|fee/i);
    expect(response.body).toMatch(/بازنگری/);
  });
});
