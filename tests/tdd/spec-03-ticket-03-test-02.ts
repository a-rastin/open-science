import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  getOrdersPage,
  loggedInWorld,
  makeOrder,
} from "./spec-03-ticket-03-harness";

const STATES = [
  "draft",
  "awaiting_acceptance",
  "in_progress",
  "awaiting_final_payment",
  "delivered",
  "in_revision",
  "cancelled",
] as const;

function titleFor(state: string) {
  return `ORDER_TITLE_${state.toUpperCase()}`;
}

function seedOrders() {
  return STATES.map((state, index) =>
    makeOrder({
      id: `filter-order-${state}`,
      customerPhone: `+9891200000${String(index + 10)}`,
      state,
      title: titleFor(state),
      deadlineAt: new Date("2026-07-01T09:00:00.000Z"),
      deadlineMissedAt: null,
      cancelledAt: state === "cancelled" ? new Date("2026-06-10T09:00:00.000Z") : null,
    }),
  );
}

async function listWithFilter(filter?: string) {
  const orders = seedOrders();
  const { world, login } = await loggedInWorld({ initialNow: FIXED_NOW, orders });
  const query = filter ? `?filter=${filter}` : "";
  const response = await getOrdersPage(world, login.rawSessionToken, query);
  expect(response.statusCode).toBe(200);
  expect(response.body).toMatch(/lang=["']fa["']/i);
  expect(response.body).toMatch(/dir=["']rtl["']/i);
  return response;
}

describe("spec-03-ticket-03 Orders list filters", () => {
  it("lists all Orders without a filter across every state", async () => {
    const response = await listWithFilter();
    for (const state of STATES) {
      expect(response.body).toContain(titleFor(state));
    }
  });

  it("returns exactly the Orders awaiting acceptance", async () => {
    const response = await listWithFilter("awaiting_acceptance");
    expect(response.body).toContain(titleFor("awaiting_acceptance"));
    for (const state of STATES.filter((candidate) => candidate !== "awaiting_acceptance")) {
      expect(response.body).not.toContain(titleFor(state));
    }
  });

  it("returns active Orders in Draft, Awaiting Acceptance, In Progress, and Awaiting Final Payment", async () => {
    const response = await listWithFilter("active");
    const active = ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"];
    for (const state of active) {
      expect(response.body).toContain(titleFor(state));
    }
    for (const state of ["delivered", "in_revision", "cancelled"]) {
      expect(response.body).not.toContain(titleFor(state));
    }
  });

  it("returns exactly delivered Orders and excludes In Revision Orders", async () => {
    const response = await listWithFilter("delivered");
    expect(response.body).toContain(titleFor("delivered"));
    for (const state of STATES.filter((candidate) => candidate !== "delivered")) {
      expect(response.body).not.toContain(titleFor(state));
    }
    expect(response.body).not.toContain(titleFor("in_revision"));
  });

  it("returns exactly cancelled Orders", async () => {
    const response = await listWithFilter("cancelled");
    expect(response.body).toContain(titleFor("cancelled"));
    for (const state of STATES.filter((candidate) => candidate !== "cancelled")) {
      expect(response.body).not.toContain(titleFor(state));
    }
  });
});
