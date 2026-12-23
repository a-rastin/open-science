import { describe, expect, it } from "vitest";
import {
  ACCEPT_TIME,
  DEFAULT_IP,
  FLASH_COOKIE,
  NORMAL_DEADLINE,
  SESSION_COOKIE,
  acceptPath,
  cookieValue,
  findCookie,
  getOrderDetail,
  header,
  loggedInWorld,
  makeAwaitingOrder,
  makeOrder,
  postAccept,
} from "./spec-03-ticket-04-harness";

const GUARD_REASON =
  /وضعیت فعلی|در انتظار تأیید مدیر|مجاز نیست|قابل پذیرش نیست|امکان پذیرش|قابل انجام نیست|پذیرفته نمی‌شود|پذیرش.*وجود ندارد|امکان‌پذیر نیست/;

describe("spec-03-ticket-04 dashboard acceptance POST", () => {
  it("accepts the Order, redirects with 303 to the detail page, and sets a Persian flash shown on the detail page", async () => {
    const order = makeAwaitingOrder({ id: "accept-http-success", rush: false });
    const { world, login } = await loggedInWorld({
      initialNow: ACCEPT_TIME,
      orders: [order],
    });

    const response = await postAccept(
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
    const flashValue = cookieValue(flashLine);
    const flash = decodeURIComponent(flashValue);
    expect(flash).toMatch(/[\u0600-\u06FF]/);

    const accepted = await world.orders.get(order.id);
    expect(accepted).toMatchObject({
      state: "in_progress",
      acceptedAt: ACCEPT_TIME,
      deadlineAt: NORMAL_DEADLINE,
    });
    expect(world.scheduler.jobs).toHaveLength(1);
    const job = world.scheduler.jobs[0];
    expect(job.kind).toBe("order.deadline_due");
    expect(job.dedupeKey).toBe(`order:${order.id}:deadline`);
    expect(job.runAt).toEqual(NORMAL_DEADLINE);
    expect(job.payload).toMatchObject({ orderId: order.id });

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
    expect(follow.body).not.toContain(acceptPath(order.id));
    expect(follow.body).not.toContain("پذیرش سفارش");
  });

  it("re-renders the detail page with a mapped Persian reason on a guard failure and changes nothing", async () => {
    const order = makeOrder({
      id: "accept-http-guard-failure",
      state: "in_progress",
      title: "عنوان در حال نگارش",
      acceptedAt: new Date("2026-05-02T09:00:00.000Z"),
      deadlineAt: new Date("2026-05-09T09:00:00.000Z"),
      deadlineMissedAt: null,
    });
    const { world, login } = await loggedInWorld({
      initialNow: ACCEPT_TIME,
      orders: [order],
    });
    const baseline = await getOrderDetail(world, login.rawSessionToken, order.id);
    const before = world.ordersRepository.snapshot();

    const response = await postAccept(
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
    expect(response.body).not.toEqual(baseline.body);
    expect(response.body).toMatch(GUARD_REASON);
    expect(header(response, "location")).toBeUndefined();
    expect(world.ordersRepository.snapshot()).toEqual(before);
    expect(world.scheduler.jobs).toHaveLength(0);
  });

  it("rejects a repeated stale accept POST without changing timestamps or scheduling another Deadline job", async () => {
    const order = makeAwaitingOrder({ id: "accept-http-repeat", rush: false });
    const { world, login } = await loggedInWorld({
      initialNow: ACCEPT_TIME,
      orders: [order],
    });

    const first = await postAccept(
      world,
      login.rawSessionToken,
      order.id,
      login.csrfToken,
    );
    expect(first.statusCode).toBe(303);
    const afterFirst = world.ordersRepository.snapshot();

    world.clock.advanceMs(24 * 60 * 60 * 1000);
    const second = await postAccept(
      world,
      login.rawSessionToken,
      order.id,
      login.csrfToken,
    );

    expect(second.statusCode).toBe(200);
    expect(second.body).toMatch(GUARD_REASON);
    expect(world.ordersRepository.snapshot()).toEqual(afterFirst);
    expect(world.scheduler.jobs).toHaveLength(1);
    const reloaded = await world.orders.get(order.id);
    expect(reloaded?.acceptedAt).toEqual(ACCEPT_TIME);
    expect(reloaded?.deadlineAt).toEqual(NORMAL_DEADLINE);
  });
});
