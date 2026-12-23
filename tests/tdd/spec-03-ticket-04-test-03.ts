import { describe, expect, it } from "vitest";
import {
  acceptPath,
  authRefusal,
  getOrderDetail,
  loggedInWorld,
  makeAwaitingOrder,
  makeOrder,
  postAccept,
  postForm,
} from "./spec-03-ticket-04-harness";

const STATES = [
  "draft",
  "awaiting_acceptance",
  "in_progress",
  "awaiting_final_payment",
  "delivered",
  "in_revision",
  "cancelled",
] as const;

describe("spec-03-ticket-04 dashboard acceptance action and protection", () => {
  it("offers the accept action only in Awaiting Acceptance, posting to the accept route with the session CSRF token", async () => {
    const orders = STATES.map((state, index) => {
      const common = {
        id: `accept-action-${state}`,
        customerPhone: `+9891200001${String(index).padStart(2, "0")}`,
        state,
        deadlineMissedAt: null,
        cancelledAt: state === "cancelled" ? new Date("2026-06-10T09:00:00.000Z") : null,
      };
      return state === "awaiting_acceptance"
        ? makeAwaitingOrder(common)
        : makeOrder({
            ...common,
            deadlineAt: new Date("2026-07-01T09:00:00.000Z"),
          });
    });
    const { world, login } = await loggedInWorld({ orders });

    for (const order of orders) {
      const response = await getOrderDetail(world, login.rawSessionToken, order.id);
      expect(response.statusCode).toBe(200);
      if (order.state === "awaiting_acceptance") {
        expect(response.body).toContain(acceptPath(order.id));
        expect(response.body).toContain("پذیرش سفارش");
        expect(response.body).toMatch(/method=["']post["']/i);
        expect(response.body).toMatch(/name=["']csrf_token["']/);
        expect(response.body).toContain(login.csrfToken);
      } else {
        expect(response.body).not.toContain(acceptPath(order.id));
        expect(response.body).not.toContain("پذیرش سفارش");
      }
    }
  });

  it("requires a Manager session and rejects missing or wrong CSRF tokens with a Persian error and no change", async () => {
    const order = makeAwaitingOrder({ id: "accept-protected" });
    const { world, login } = await loggedInWorld({ orders: [order] });
    const before = world.ordersRepository.snapshot();

    const anonymous = await postForm(world.app, acceptPath(order.id), {
      csrf_token: login.csrfToken,
    });
    authRefusal(anonymous);
    expect(world.ordersRepository.snapshot()).toEqual(before);
    expect(world.scheduler.jobs).toHaveLength(0);

    for (const csrf of [undefined, "wrong-csrf-token"]) {
      const response = await postAccept(world, login.rawSessionToken, order.id, csrf);
      expect([200, 400, 403]).toContain(response.statusCode);
      expect(response.body).toMatch(/توکن|امنیتی|نامعتبر/);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expect(world.ordersRepository.snapshot()).toEqual(before);
      expect(world.scheduler.jobs).toHaveLength(0);
    }
  });
});
