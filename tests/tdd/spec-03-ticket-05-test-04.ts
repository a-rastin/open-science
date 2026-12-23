import { describe, expect, it } from "vitest";
import {
  ALL_STATES,
  MANAGER_STATES,
  authRefusal,
  cancelPath,
  getOrderDetail,
  header,
  loggedInWorld,
  makeStateOrder,
  postCancel,
  postForm,
} from "./spec-03-ticket-05-harness";

describe("spec-03-ticket-05 dashboard cancel action visibility and protection", () => {
  it("offers لغو سفارش posting to the cancel route with the session CSRF token only for Manager-cancellable states", async () => {
    const orders = ALL_STATES.map((state, index) =>
      makeStateOrder(state, {
        id: `cancel-action-${state}`,
        customerPhone: `+9891200001${String(index).padStart(2, "0")}`,
      }),
    );
    const { world, login } = await loggedInWorld({ orders });

    for (const order of orders) {
      const response = await getOrderDetail(
        world,
        login.rawSessionToken,
        order.id,
      );
      expect(response.statusCode).toBe(200);
      if (MANAGER_STATES.includes(order.state)) {
        expect(response.body).toContain(cancelPath(order.id));
        expect(response.body).toContain("لغو سفارش");
        expect(response.body).toMatch(/method=["']post["']/i);
        expect(response.body).toMatch(/name=["']csrf_token["']/);
        expect(response.body).toContain(login.csrfToken);
      } else {
        expect(response.body).not.toContain(cancelPath(order.id));
        expect(response.body).not.toContain("لغو سفارش");
      }
    }
  });

  it("requires a Manager session and rejects missing or wrong CSRF tokens with a Persian error and no change", async () => {
    const order = makeStateOrder("awaiting_acceptance", {
      id: "cancel-protected",
    });
    const { world, login } = await loggedInWorld({ orders: [order] });
    await world.conversations.save({
      chatId: "chat-protected",
      step: "quote",
      draftOrderId: order.id,
    });
    const before = world.ordersRepository.snapshot();
    const conversationsBefore = world.conversations.snapshot();

    const anonymous = await postForm(
      world.app,
      cancelPath(order.id),
      { csrf_token: login.csrfToken },
      { headers: {} },
    );
    authRefusal(anonymous);
    expect(world.ordersRepository.snapshot()).toEqual(before);
    expect(world.conversations.snapshot()).toEqual(conversationsBefore);

    for (const csrf of [undefined, "wrong-csrf-token"]) {
      const response = await postCancel(
        world,
        login.rawSessionToken,
        order.id,
        csrf,
      );
      expect([200, 400, 403]).toContain(response.statusCode);
      const body = response.body;
      expect(body).toMatch(/[\u0600-\u06FF]/);
      expect(body).toMatch(/توکن|امنیتی|نامعتبر/);
      expect(header(response, "location")).toBeUndefined();
      expect(world.ordersRepository.snapshot()).toEqual(before);
      expect(world.conversations.snapshot()).toEqual(conversationsBefore);
    }
  });
});
