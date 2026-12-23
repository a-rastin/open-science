import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  getOrderDetail,
  getOrdersPage,
  loggedInWorld,
  makeOrder,
  makePayment,
} from "./spec-03-ticket-03-harness";

const PHONE = "+989121234567";

describe("spec-03-ticket-03 dashboard rendering safety and read-only interface use", () => {
  it("HTML-escapes Customer-provided values in both the Orders list and Order detail", async () => {
    const title = "<script>alert('title')</script> & <b>bold</b>";
    const university = "<img src=x onerror=alert('university')>";
    const order = makeOrder({
      id: "order-escaping",
      customerPhone: PHONE,
      state: "in_progress",
      title,
      university,
      deadlineAt: new Date("2027-01-01T09:00:00.000Z"),
      deadlineMissedAt: null,
    });
    const { world, login } = await loggedInWorld({ initialNow: FIXED_NOW, orders: [order] });

    const list = await getOrdersPage(world, login.rawSessionToken);
    const detail = await getOrderDetail(world, login.rawSessionToken, order.id);

    expect(list.statusCode).toBe(200);
    expect(detail.statusCode).toBe(200);
    for (const response of [list, detail]) {
      expect(response.body).not.toContain(title);
      expect(response.body).not.toContain(university);
      expect(response.body).not.toMatch(/<script/i);
      expect(response.body).not.toMatch(/<img[^>]*onerror/i);
      expect(response.body).toContain("&lt;script&gt;");
    }
    expect(detail.body).toContain("&lt;img src=x onerror=alert(");
    expect(detail.body).toContain("&amp;");
  });

  it("reads Orders and Payments through module interfaces without writing any state on list or detail GETs", async () => {
    const order = makeOrder({
      id: "order-readonly",
      customerPhone: PHONE,
      state: "awaiting_acceptance",
      deadlineAt: new Date("2026-07-01T09:00:00.000Z"),
      deadlineMissedAt: null,
    });
    const payment = makePayment({
      id: "payment-readonly",
      orderId: order.id,
      amountStars: 400,
    });
    const { world, login } = await loggedInWorld({
      initialNow: FIXED_NOW,
      orders: [order],
      payments: [payment],
    });
    const ordersBefore = world.ordersRepository.snapshot();
    const paymentsBefore = world.paymentsRepository.snapshot();
    world.ordersRepository.writes = 0;
    world.paymentsRepository.writes = 0;

    const list = await getOrdersPage(world, login.rawSessionToken);
    const detail = await getOrderDetail(world, login.rawSessionToken, order.id);
    const missing = await getOrderDetail(world, login.rawSessionToken, "no-such-order");

    expect(list.statusCode).toBe(200);
    expect(detail.statusCode).toBe(200);
    expect(missing.statusCode).toBe(404);
    expect(list.body).toContain(order.title);
    expect(detail.body).toContain(order.title);
    expect(world.ordersRepository.snapshot()).toEqual(ordersBefore);
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(world.ordersRepository.writes).toBe(0);
    expect(world.paymentsRepository.writes).toBe(0);
  });
});
