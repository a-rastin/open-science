import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  JUST_BEYOND_WINDOW,
  NOW_VALUE,
  WINDOW_END,
  combinedText,
  createDeliveredTicket07World,
  invoiceEnsureJobs,
  loginManager,
  makeDocx,
  messagesSince,
  postConfirmRevision,
  revisionFeeInvoices,
  sendDocx,
  sendMessage,
  startRevisionIntake,
} from "./spec-08-ticket-07-harness";

describe("spec-08-ticket-07 free eligibility and Revision Window boundary", () => {
  it("keeps an exact-boundary unspent Free Revision Entitlement free through edits and spends it only at free confirmation without reading Pricing", async () => {
    const { world, order } = await createDeliveredTicket07World(7101, {
      initialNow: WINDOW_END,
    });
    await startRevisionIntake(world, order.id);
    await sendMessage(world, "متن اولیه");

    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      status: "submitted",
      feeRequired: false,
      feeStars: null,
      feeVersion: null,
    });
    expect(revisionFeeInvoices(world, order.id)).toEqual([]);
    expect(invoiceEnsureJobs(world, request!.id)).toEqual([]);

    await sendMessage(world, "متن ویرایش‌شده");
    await sendDocx(
      world,
      makeDocx({ fileName: "edit.docx", fileUniqueId: "docx-unique-7101" }),
    );

    const edited = await world.revisions.get(request!.id);
    expect(edited).toMatchObject({
      feeRequired: false,
      feeStars: null,
      feeVersion: null,
      contentText: "متن ویرایش‌شده",
      docxFileName: "edit.docx",
    });
    expect(revisionFeeInvoices(world, order.id)).toEqual([]);
    expect(invoiceEnsureJobs(world, request!.id)).toEqual([]);

    world.removePricingPointer();
    const eventsMark = world.pricingRepository.events.length;
    const login = await loginManager(world);
    const response = await postConfirmRevision(world, login, request!.id);

    expect(response.statusCode).toBe(303);
    const confirmed = await world.revisions.get(request!.id);
    expect(confirmed).toMatchObject({
      status: "confirmed",
      chargeKind: "free",
      feeRequired: false,
      feeStars: null,
      feeVersion: null,
      confirmedAt: WINDOW_END,
      turnaroundDeadlineAt: new Date(WINDOW_END.getTime() + 4 * DAY_MS),
    });
    expect(world.pricingRepository.events.slice(eventsMark)).toEqual([]);
    expect(
      (await world.revisionsRepository.getEntitlement(order.id))
        ?.freeRevisionSpentAt,
    ).toEqual(WINDOW_END);
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
    expect(revisionFeeInvoices(world, order.id)).toEqual([]);
    expect(invoiceEnsureJobs(world, request!.id)).toEqual([]);
  });

  it("leaves an eligible submission unassessed through time passing and text and docx edits", async () => {
    const { world, order } = await createDeliveredTicket07World(7102, {
      initialNow: NOW_VALUE,
    });
    await startRevisionIntake(world, order.id);
    await sendMessage(world, "درخواست داخل پنجره");
    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      status: "submitted",
      feeRequired: false,
      feeStars: null,
      feeVersion: null,
    });

    world.clock.set(JUST_BEYOND_WINDOW);
    const mark = world.gateway.messages.length;
    await sendMessage(world, "متن پس از پایان پنجره");
    await sendDocx(
      world,
      makeDocx({ fileName: "after-window.docx", fileUniqueId: "docx-unique-7102" }),
    );

    const edited = await world.revisions.get(request!.id);
    expect(edited).toMatchObject({
      status: "submitted",
      feeRequired: false,
      feeStars: null,
      feeVersion: null,
      contentText: "متن پس از پایان پنجره",
      docxFileName: "after-window.docx",
    });
    expect(revisionFeeInvoices(world, order.id)).toEqual([]);
    expect(invoiceEnsureJobs(world, request!.id)).toEqual([]);
    expect(
      (await world.revisionsRepository.getEntitlement(order.id))
        ?.freeRevisionSpentAt ?? null,
    ).toBeNull();
    expect(
      combinedText(messagesSince(world, mark)).includes("هزینهٔ بازنگری"),
    ).toBe(true);
  });
});
