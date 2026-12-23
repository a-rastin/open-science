import { describe, expect, it } from "vitest";
import {
  DEFAULT_IP,
  FLASH_COOKIE,
  NON_CANCELLABLE_STATES,
  NOW,
  SESSION_COOKIE,
  cancelPath,
  cookieValue,
  findCookie,
  getOrderDetail,
  header,
  loggedInWorld,
  makePayment,
  makeStateOrder,
  postCancel,
} from "./spec-03-ticket-05-harness";

const GUARD_REASON =
  /وضعیت فعلی|مجاز نیست|قابل لغو|امکان لغو|لغو.*نیست|غیرقابل لغو/;

describe("spec-03-ticket-05 dashboard cancel POST", () => {
  it("cancels the Order, responds with a 303 redirect and Persian flash, clears the draft reference, and shows no cancel action afterwards", async () => {
    const order = makeStateOrder("awaiting_acceptance", {
      id: "cancel-http-success",
    });
    const payment = makePayment({
      id: "payment-cancel-success",
      orderId: order.id,
      purpose: "deposit",
      amountStars: 400,
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
      payments: [payment],
    });
    await world.conversations.save({
      chatId: "chat-cancel-success",
      step: "quote",
      draftOrderId: order.id,
    });
    const paymentsBefore = world.paymentsRepository.snapshot();

    const response = await postCancel(
      world,
      login.rawSessionToken,
      order.id,
      login.csrfToken,
    );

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
    const flashValue = cookieValue(flashLine);
    const flash = decodeURIComponent(flashValue);
    expect(flash).toMatch(/[\u0600-\u06FF]/);

    expect(await world.orders.get(order.id)).toMatchObject({
      id: order.id,
      state: "cancelled",
      cancelledAt: NOW,
      updatedAt: NOW,
    });
    expect(world.paymentsRepository.snapshot()).toEqual(paymentsBefore);
    expect(world.gateway.refundCalls).toEqual([]);
    expect(
      (await world.conversations.get("chat-cancel-success"))?.draftOrderId ?? null,
    ).toBeNull();

    const follow = await world.app.inject({
      method: "GET",
      url: `/manager/orders/${encodeURIComponent(order.id)}`,
      remoteAddress: DEFAULT_IP,
      headers: {
        cookie: `${SESSION_COOKIE}=${login.rawSessionToken}; ${FLASH_COOKIE}=${flashValue}`,
      },
    });
    expect(follow.statusCode).toBe(200);
    expect(follow.body).toContain(flash);
    expect(follow.body).toContain("لغوشده");
    expect(follow.body).not.toContain(cancelPath(order.id));
    expect(follow.body).not.toContain("لغو سفارش");
  });

  it("re-renders the detail page with a mapped Persian reason on a guard failure and changes nothing", async () => {
    const orders = NON_CANCELLABLE_STATES.map((state, index) =>
      makeStateOrder(state, {
        id: `cancel-guard-${state}`,
        customerPhone: `+9891200002${String(index).padStart(2, "0")}`,
      }),
    );
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders,
    });

    for (const order of orders) {
      const before = world.ordersRepository.snapshot();
      const response = await postCancel(
        world,
        login.rawSessionToken,
        order.id,
        login.csrfToken,
      );

      expect(response.statusCode).toBe(200);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(response.body).toMatch(/lang=["']fa["']/i);
      expect(response.body).toMatch(/dir=["']rtl["']/i);
      expect(response.body).toContain(order.title!);
      expect(response.body).toMatch(GUARD_REASON);
      expect(header(response, "location")).toBeUndefined();
      expect(findCookie(response, FLASH_COOKIE)).toBeUndefined();
      expect(world.ordersRepository.snapshot()).toEqual(before);
      expect((await world.orders.get(order.id))?.state).toBe(order.state);
    }
  });

  it("rejects a repeated or stale cancel POST without changing the cancelled Order", async () => {
    const order = makeStateOrder("in_progress", {
      id: "cancel-http-repeat",
    });
    const { world, login } = await loggedInWorld({
      initialNow: NOW,
      orders: [order],
    });
    await world.conversations.save({
      chatId: "chat-cancel-repeat",
      step: null,
      draftOrderId: order.id,
    });

    const first = await postCancel(
      world,
      login.rawSessionToken,
      order.id,
      login.csrfToken,
    );
    expect(first.statusCode).toBe(303);
    const afterFirst = world.ordersRepository.snapshot();
    const conversationsAfterFirst = world.conversations.snapshot();
    const cancelled = await world.orders.get(order.id);

    world.clock.advanceMs(60 * 60 * 1000);
    const second = await postCancel(
      world,
      login.rawSessionToken,
      order.id,
      login.csrfToken,
    );

    expect(second.statusCode).toBe(200);
    expect(second.body).toMatch(GUARD_REASON);
    expect(header(second, "location")).toBeUndefined();
    expect(findCookie(second, FLASH_COOKIE)).toBeUndefined();
    expect(world.ordersRepository.snapshot()).toEqual(afterFirst);
    expect(world.conversations.snapshot()).toEqual(conversationsAfterFirst);
    expect(await world.orders.get(order.id)).toEqual(cancelled);
    expect(cancelled?.cancelledAt).toEqual(NOW);
  });
});
