import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  authRefusal,
  createTestWorld,
  getOrdersPage,
  header,
  loggedInWorld,
  makeOrder,
  makePayment,
} from "./spec-03-ticket-03-harness";

const PHONE_A = "+989121234567";
const PHONE_B = "+989120000002";

describe("spec-03-ticket-03 Orders list", () => {
  it("requires a valid Manager session and reveals no seeded Order data without one", async () => {
    const order = makeOrder({
      id: "order-private",
      customerPhone: PHONE_A,
      state: "in_progress",
      title: "PRIVATE_TITLE_TOKEN",
      university: "PRIVATE_UNIVERSITY_TOKEN",
    });
    const world = createTestWorld({ orders: [order] });

    const response = await world.app.inject({
      method: "GET",
      url: "/manager/orders",
      remoteAddress: "203.0.113.10",
    });

    authRefusal(response);
    expect(response.body).not.toContain("PRIVATE_TITLE_TOKEN");
    expect(response.body).not.toContain("PRIVATE_UNIVERSITY_TOKEN");
    expect(response.body).not.toContain(PHONE_A);
  });

  it("lists Orders with Persian state labels, Jalali Asia/Tehran Deadlines, a payment summary, and Order links", async () => {
    const awaiting = makeOrder({
      id: "order-awaiting",
      customerPhone: PHONE_A,
      state: "awaiting_acceptance",
      title: "عنوان سفارش در انتظار",
      acceptedAt: null,
      deadlineAt: null,
      readyAt: null,
      deadlineMissedAt: null,
      rush: false,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    const inProgress = makeOrder({
      id: "order-progress",
      customerPhone: PHONE_B,
      state: "in_progress",
      title: "عنوان سفارش در حال نگارش",
      rush: true,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
      // 2026-06-20T21:00Z is 2026-06-21 00:30 in Asia/Tehran, i.e. 1405/03/31.
      deadlineAt: new Date("2026-06-20T21:00:00.000Z"),
      deadlineMissedAt: null,
    });
    const payment = makePayment({
      id: "payment-deposit-list",
      orderId: awaiting.id,
      purpose: "deposit",
      amountStars: 400,
      paidAt: new Date("2026-06-14T10:00:00.000Z"),
      appliedAt: new Date("2026-06-14T10:00:00.000Z"),
    });

    const { world, login } = await loggedInWorld({
      initialNow: FIXED_NOW,
      orders: [awaiting, inProgress],
      payments: [payment],
    });

    const response = await getOrdersPage(world, login.rawSessionToken);

    expect(response.statusCode).toBe(200);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toMatch(/lang=["']fa["']/i);
    expect(response.body).toMatch(/dir=["']rtl["']/i);
    expect(header(response, "referrer-policy")).toBe("no-referrer");
    expect(header(response, "x-content-type-options")).toBe("nosniff");
    expect(header(response, "x-frame-options")).toMatch(/DENY/i);
    expect(header(response, "content-security-policy")).toMatch(/default-src\s+'none'/i);

    expect(response.body).toContain("در انتظار تأیید مدیر");
    expect(response.body).toContain("در حال نگارش");
    expect(response.body).toContain(awaiting.title);
    expect(response.body).toContain(inProgress.title);
    expect(response.body).toContain(`/manager/orders/${awaiting.id}`);
    expect(response.body).toContain(`/manager/orders/${inProgress.id}`);

    expect(response.body).toMatch(/۱۴۰۵\/۰?۳\/۳۱|۳۱ خرداد ۱۴۰۵/);
    expect(response.body).not.toMatch(/۱۴۰۵\/۰?۳\/۳۰|۳۰ خرداد ۱۴۰۵/);
    expect(response.body).not.toMatch(/2026-06-20/);

    expect(response.body).toMatch(/پرداخت/);
    expect(response.body).toContain("۴۰۰");

    expect(response.body).not.toContain("مهلت گذشته");
  });
});
