import { describe, expect, it } from "vitest";
import {
  DEFAULT_IP,
  FIXED_NOW,
  authRefusal,
  getOrderDetail,
  header,
  loggedInWorld,
  makeOrder,
  makePayment,
} from "./spec-03-ticket-03-harness";

const PHONE = "+989121234567";

const STATE_LABELS: Record<string, string> = {
  draft: "پیش‌نویس",
  awaiting_acceptance: "در انتظار تأیید مدیر",
  in_progress: "در حال نگارش",
  awaiting_final_payment: "در انتظار تسویه",
  delivered: "تحویل‌شده",
  in_revision: "در حال بازنگری",
  cancelled: "لغوشده",
};

describe("spec-03-ticket-03 Order detail", () => {
  it("shows Customer phone, University, Degree and Major labels, Title, Rush, Persian quote, state, dates, Deadline, and Deposit Payment facts", async () => {
    const order = makeOrder({
      id: "order-detail-44",
      customerPhone: PHONE,
      state: "awaiting_final_payment",
      university: "دانشگاه علوم پزشکی تهران",
      degree: "clinical_specialty_doctorate",
      major: "internal_medicine",
      title: "عنوان تفصیلی سفارش",
      rush: true,
      totalStars: 1150,
      depositStars: 575,
      finalPaymentStars: 575,
      createdAt: new Date("2026-05-01T10:00:00.000Z"),
      acceptedAt: new Date("2026-05-02T10:00:00.000Z"),
      readyAt: new Date("2026-05-05T10:00:00.000Z"),
      deadlineAt: new Date("2026-06-20T21:00:00.000Z"),
      deadlineMissedAt: null,
      cancelledAt: null,
    });
    const depositPayment = makePayment({
      id: "payment-deposit-detail",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 575,
      paidAt: new Date("2026-05-03T10:00:00.000Z"),
      appliedAt: new Date("2026-05-03T10:00:00.000Z"),
      telegramPaymentChargeId: "charge-deposit-detail",
      providerPaymentChargeId: "provider-deposit-detail",
    });

    const { world, login } = await loggedInWorld({
      initialNow: FIXED_NOW,
      orders: [order],
      payments: [depositPayment],
    });

    const response = await getOrderDetail(world, login.rawSessionToken, order.id);

    expect(response.statusCode).toBe(200);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toMatch(/lang=["']fa["']/i);
    expect(response.body).toMatch(/dir=["']rtl["']/i);

    expect(response.body).toContain(PHONE);
    expect(response.body).toContain("دانشگاه علوم پزشکی تهران");
    expect(response.body).toContain("دکتری تخصصی بالینی");
    expect(response.body).toContain("بیماری‌های داخلی");
    expect(response.body).not.toContain("clinical_specialty_doctorate");
    expect(response.body).not.toContain("internal_medicine");
    expect(response.body).toContain(order.title);
    expect(response.body).toContain("عجله دارم");
    expect(response.body).not.toContain("عادی");
    expect(response.body).toContain("در انتظار تسویه");

    expect(response.body).toContain("مبلغ کل");
    expect(response.body).toMatch(/۱۱۵۰|۱٬۱۵۰/);
    expect(response.body).toContain("پیش‌پرداخت");
    expect(response.body).toContain("تسویه نهایی");
    expect(response.body).toContain("۵۷۵");
    expect(response.body).not.toContain("1150");
    expect(response.body).not.toContain("575");

    // All dates are Jalali in Asia/Tehran with Persian digits.
    expect(response.body).toMatch(/۱۴۰۵\/۰?۲\/۱۱|۱۱ اردیبهشت ۱۴۰۵/);
    expect(response.body).toMatch(/۱۴۰۵\/۰?۲\/۱۲|۱۲ اردیبهشت ۱۴۰۵/);
    expect(response.body).toMatch(/۱۴۰۵\/۰?۲\/۱۳|۱۳ اردیبهشت ۱۴۰۵/);
    expect(response.body).toMatch(/۱۴۰۵\/۰?۲\/۱۵|۱۵ اردیبهشت ۱۴۰۵/);
    expect(response.body).toMatch(/۱۴۰۵\/۰?۳\/۳۱|۳۱ خرداد ۱۴۰۵/);
    expect(response.body).not.toMatch(/2026-05-0|2026-06-20/);

    // Deposit Payment facts include the Payment's own paid date and amount.
    expect(response.body).toMatch(/پرداخت/);
    expect(response.body).toMatch(/۱۴۰۵\/۰?۲\/۱۳|۱۳ اردیبهشت ۱۴۰۵/);
  });

  it("shows the Rush normal choice for a non-Rush Order", async () => {
    const order = makeOrder({
      id: "order-normal-rush",
      customerPhone: PHONE,
      state: "delivered",
      rush: false,
      deadlineMissedAt: null,
    });
    const { world, login } = await loggedInWorld({ orders: [order] });

    const response = await getOrderDetail(world, login.rawSessionToken, order.id);

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("عادی");
    expect(response.body).not.toContain("عجله دارم");
  });

  it("renders the Order detail page for every Order state", async () => {
    const states = Object.keys(STATE_LABELS);
    const orders = states.map((state, index) =>
      makeOrder({
        id: `detail-state-${state}`,
        customerPhone: `+9891200001${String(index).padStart(2, "0")}`,
        state,
        title: `TITLE_DETAIL_${state.toUpperCase()}`,
        deadlineAt: new Date("2026-07-01T09:00:00.000Z"),
        deadlineMissedAt: null,
        cancelledAt: state === "cancelled" ? new Date("2026-06-10T09:00:00.000Z") : null,
      }),
    );
    const { world, login } = await loggedInWorld({ orders });

    for (const order of orders) {
      const response = await getOrderDetail(world, login.rawSessionToken, order.id);
      expect(response.statusCode).toBe(200);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(response.body).toMatch(/[؀-ۿ]/);
      expect(response.body).toContain(order.customerPhone);
      expect(response.body).toContain(order.title!);
      expect(response.body).toContain(STATE_LABELS[order.state]);
    }
  });

  it("renders a Draft Order with missing optional details without crashing", async () => {
    const draft = makeOrder({
      id: "draft-empty-detail",
      customerPhone: PHONE,
      state: "draft",
      university: null,
      degree: null,
      major: null,
      title: null,
      rush: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
      acceptedAt: null,
      deadlineAt: null,
      readyAt: null,
      deadlineMissedAt: null,
    });
    const { world, login } = await loggedInWorld({ orders: [draft] });

    const response = await getOrderDetail(world, login.rawSessionToken, draft.id);

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(PHONE);
    expect(response.body).toContain("پیش‌نویس");
  });

  it("requires a valid Manager session for the Order detail page without leaking data", async () => {
    const order = makeOrder({
      id: "detail-protected",
      customerPhone: PHONE,
      state: "in_progress",
      title: "SECRET_DETAIL_TITLE",
    });
    const world = (await loggedInWorld({ orders: [order] })).world;

    const response = await world.app.inject({
      method: "GET",
      url: `/manager/orders/${order.id}`,
      remoteAddress: DEFAULT_IP,
    });

    authRefusal(response);
    expect(response.body).not.toContain("SECRET_DETAIL_TITLE");
    expect(response.body).not.toContain(PHONE);
  });

  it("renders a Persian not-found page for an unknown Order id without exposing other Order data", async () => {
    const other = makeOrder({
      id: "existing-order",
      customerPhone: PHONE,
      state: "in_progress",
      title: "OTHER_ORDER_TITLE",
      university: "OTHER_ORDER_UNIVERSITY",
    });
    const payment = makePayment({
      id: "other-payment",
      orderId: other.id,
      amountStars: 400,
    });
    const { world, login } = await loggedInWorld({
      initialNow: FIXED_NOW,
      orders: [other],
      payments: [payment],
    });

    const response = await getOrderDetail(world, login.rawSessionToken, "unknown-order-id");

    expect(response.statusCode).toBe(404);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toMatch(/lang=["']fa["']/i);
    expect(response.body).toMatch(/dir=["']rtl["']/i);
    expect(response.body).toMatch(/[؀-ۿ]/);
    expect(response.body).toContain("سفارش");
    expect(response.body).toContain("یافت نشد");
    expect(response.body).not.toContain("OTHER_ORDER_TITLE");
    expect(response.body).not.toContain("OTHER_ORDER_UNIVERSITY");
    expect(response.body).not.toContain(PHONE);
    expect(response.body).not.toContain("۴۰۰");
  });
});
