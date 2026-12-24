import { describe, expect, it } from "vitest";
import {
  CUSTOMER_PHONE,
  RUSH_PROMPT_TEXT,
  allDisabledSwitches,
  bindCustomer,
  collectButtons,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket06World,
  makeDraft,
  makeDeliveredOrder,
  openOrderDetail,
  openRevisionIntake,
  postConfirmRevision,
  publishPricesViaDashboard,
  restartOperations,
  resumeOrderAction,
  sendCallbackSafely,
  sendPreCheckout,
  sendSuccessfulPayment,
  sendTextSafely,
  uuid,
} from "./spec-09-ticket-06-harness";

describe("spec-09-ticket-06 Revision Fee and frozen obligations", () => {
  it("assesses a new Revision Fee from current pricing during a full pause, not the last enabled rates", async () => {
    const { world, login, cookie } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const order = makeDeliveredOrder({ id: uuid(6631) });
    world.ordersRepository.seed(order);

    await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
      amounts: {
        phd_base: "900",
        rush_surcharge: "200",
        revision_fee: "175",
      },
      enabled: allDisabledSwitches(),
    });

    const detail = await openOrderDetail(world, order.id);
    expect(
      collectButtons(detail).some((button) => button.text === "درخواست بازنگری"),
    ).toBe(true);
    await openRevisionIntake(world, order.id);

    const submitted = await sendTextSafely(
      world,
      "لطفاً بخش نتیجه را اصلاح کنید.",
    );
    expect(submitted.thrown).toBeNull();
    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      orderId: order.id,
      status: "submitted",
      feeRequired: true,
      feeStars: 175,
      feeVersion: 2,
    });
    expect(submitted.text).toContain("۱۷۵");
    expect(submitted.text).not.toContain("۱۰۰ ستاره");

    const invoices = invoicesForOrder(world, order.id, "revision_fee");
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      orderId: order.id,
      revisionRequestId: request!.id,
      amountStars: 175,
    });
    expect(world.gateway.invoiceLinks.at(-1)?.prices).toEqual([
      { label: "هزینهٔ بازنگری", amount: 175 },
    ]);
  });

  it("keeps a frozen Revision Fee obligation payable and confirmable without current pricing", async () => {
    const { world, login } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const order = makeDeliveredOrder({ id: uuid(6632) });
    world.ordersRepository.seed(order);
    await openRevisionIntake(world, order.id);
    const submitted = await sendTextSafely(world, "درخواست بازنگری من");
    expect(submitted.thrown).toBeNull();
    const request = await world.revisions.findActiveForOrder(order.id);
    expect(request).toMatchObject({
      orderId: order.id,
      status: "submitted",
      feeRequired: true,
      feeStars: 100,
      feeVersion: 1,
    });
    const invoice = invoicesForOrder(world, order.id, "revision_fee")[0];
    expect(invoice).toMatchObject({
      orderId: order.id,
      revisionRequestId: request!.id,
      amountStars: 100,
    });

    world.pricingRepository.setCurrent(null);
    restartOperations(world);
    await sendPreCheckout(world, {
      preCheckoutQueryId: "pc-6632",
      invoicePayload: invoice.payload,
      totalAmount: 100,
    });
    expect(world.gateway.preCheckoutAnswers.at(-1)).toEqual({
      preCheckoutQueryId: "pc-6632",
      ok: true,
    });
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 100,
      chargeId: "tg-rev-6632",
      providerChargeId: "prov-6632",
    });
    expect(
      await world.payments.findApplied({
        orderId: order.id,
        purpose: "revision_fee",
        revisionRequestId: request!.id,
      }),
    ).toMatchObject({ amountStars: 100, refundedAt: null });

    const confirmed = await postConfirmRevision(world, login, request!.id);
    expect(confirmed.statusCode).toBe(303);
    expect(await world.revisions.get(request!.id)).toMatchObject({
      status: "confirmed",
      feeRequired: true,
      feeStars: 100,
      feeVersion: 1,
      chargeKind: "fee",
    });
    expect((await world.orders.get(order.id))?.state).toBe("in_revision");
  });

  it("keeps a frozen Quote Deposit obligation payable without current pricing", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = makeDraft({
      id: uuid(6633),
      customerPhone: CUSTOMER_PHONE,
      university: "دانشگاه تهران",
      degree: "phd",
      major: "مهندسی برق",
      title: "عنوان پروژه",
      studentName: "سارا احمدی",
      supervisorNames: "دکتر رضایی",
      advisorNames: null,
      advisorAnswered: true,
    });
    world.ordersRepository.seed(draft);

    const started = await resumeOrderAction(world, draft.id);
    expect(started.thrown).toBeNull();
    expect(started.text).toContain(RUSH_PROMPT_TEXT);
    const offer = latestRushOffer(started.messages);
    const bound = await sendCallbackSafely(world, offer.no.data);
    expect(bound.thrown).toBeNull();
    expect(await world.orders.get(draft.id)).toMatchObject({
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    const invoice = invoicesForOrder(world, draft.id, "deposit")[0];
    expect(invoice).toMatchObject({ amountStars: 400 });

    world.pricingRepository.setCurrent(null);
    restartOperations(world);
    await sendPreCheckout(world, {
      preCheckoutQueryId: "pc-6633",
      invoicePayload: invoice.payload,
      totalAmount: 400,
    });
    expect(world.gateway.preCheckoutAnswers.at(-1)).toEqual({
      preCheckoutQueryId: "pc-6633",
      ok: true,
    });
    await sendSuccessfulPayment(world, {
      invoicePayload: invoice.payload,
      totalAmount: 400,
      chargeId: "tg-dep-6633",
      providerChargeId: "prov-6633",
    });
    expect(
      await world.payments.findApplied({
        orderId: draft.id,
        purpose: "deposit",
      }),
    ).toMatchObject({ amountStars: 400, refundedAt: null });
    expect((await world.orders.get(draft.id))?.state).toBe(
      "awaiting_acceptance",
    );
  });
});
