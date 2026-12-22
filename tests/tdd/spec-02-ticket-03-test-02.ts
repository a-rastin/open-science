import { describe, expect, it } from "vitest";
import { createOrders, createPricing } from "../../src/modules/ordering/index";

const FIXED_NOW = new Date("2026-05-04T10:00:00.000Z");
const SETTLED_NOW = new Date("2026-05-04T10:15:00.000Z");
const CUSTOMER_PHONE = "+989121234567";

const ACTIVE_STATES = ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"];
const ALL_STATES = [...ACTIVE_STATES, "delivered", "in_revision", "cancelled"];
const MAJORS_BY_DEGREE: Record<string, string[]> = {
  professional_doctorate: ["medicine", "dentistry", "pharmacy"],
  clinical_specialty_doctorate: ["internal_medicine", "general_surgery"],
};

class FakeOrdersRepository {
  rows = new Map<string, any>();

  snapshot() {
    return new Map([...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]));
  }

  restore(snapshot: Map<string, any>) {
    this.rows = snapshot;
  }

  private validate(row: any) {
    if (row.service !== "proposal_writing") {
      throw new Error("orders.service must be fixed to proposal_writing");
    }
    if (!ALL_STATES.includes(row.state)) {
      throw new Error(`invalid order state: ${row.state}`);
    }
    if (!row.declarationAcceptedAt) {
      throw new Error("declarationAcceptedAt is required");
    }
    if (row.degree !== null && row.degree !== undefined) {
      if (!(row.degree in MAJORS_BY_DEGREE)) {
        throw new Error(`invalid degree: ${row.degree}`);
      }
    }
    if (row.major !== null && row.major !== undefined) {
      if (!row.degree || !MAJORS_BY_DEGREE[row.degree]?.includes(row.major)) {
        throw new Error("major must be valid for degree");
      }
    }
    const quote = [row.totalStars, row.depositStars, row.finalPaymentStars];
    if (quote.some((value) => value !== null && value !== undefined)) {
      if (quote.some((value) => !Number.isInteger(value) || value <= 0)) {
        throw new Error("quote values must be positive whole Stars");
      }
      if (row.totalStars !== row.depositStars + row.finalPaymentStars) {
        throw new Error("quote total must equal deposit plus final payment");
      }
      if (row.depositStars !== row.finalPaymentStars) {
        throw new Error("quote halves must be equal");
      }
    }
    if (row.state !== "draft") {
      for (const field of ["university", "degree", "major", "title"]) {
        if (row[field] === null || row[field] === undefined || row[field] === "") {
          throw new Error(`non-Draft order requires ${field}`);
        }
      }
      if (typeof row.rush !== "boolean") {
        throw new Error("non-Draft order requires rush");
      }
      if (quote.some((value) => value === null || value === undefined)) {
        throw new Error("non-Draft order requires complete frozen quote");
      }
    }
  }

  private assertActiveSlot(row: any) {
    if (!ACTIVE_STATES.includes(row.state)) return;
    for (const existing of this.rows.values()) {
      if (
        existing.id !== row.id &&
        existing.customerPhone === row.customerPhone &&
        ACTIVE_STATES.includes(existing.state)
      ) {
        const error = new Error("سفارش فعال دیگری برای این مشتری وجود دارد.");
        (error as any).code = "ORDER_ACTIVE_EXISTS";
        throw error;
      }
    }
  }

  async insert(row: any) {
    this.validate(row);
    this.assertActiveSlot(row);
    this.rows.set(row.id, structuredClone(row));
  }

  async update(row: any) {
    this.validate(row);
    if (!this.rows.has(row.id)) throw new Error("order not found");
    this.assertActiveSlot(row);
    this.rows.set(row.id, structuredClone(row));
  }

  async getById(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async findActiveByCustomer(customerPhone: string) {
    for (const row of this.rows.values()) {
      if (row.customerPhone === customerPhone && ACTIVE_STATES.includes(row.state)) {
        return structuredClone(row);
      }
    }
    return null;
  }

  async listByCustomer(customerPhone: string) {
    return [...this.rows.values()]
      .filter((row) => row.customerPhone === customerPhone)
      .map((row) => structuredClone(row));
  }

  seed(row: any) {
    this.validate(row);
    this.rows.set(row.id, structuredClone(row));
  }
}

function makeOrder(overrides: Record<string, any> = {}) {
  return {
    id: "seed-order-1",
    customerPhone: CUSTOMER_PHONE,
    service: "proposal_writing",
    state: "delivered",
    declarationAcceptedAt: new Date("2026-02-01T00:00:00.000Z"),
    university: "دانشگاه تهران",
    degree: "professional_doctorate",
    major: "medicine",
    title: "عنوان پیشنهادی",
    rush: false,
    totalStars: 800,
    depositStars: 400,
    finalPaymentStars: 400,
    acceptedAt: new Date("2026-02-02T00:00:00.000Z"),
    deadlineAt: new Date("2026-02-09T00:00:00.000Z"),
    readyAt: new Date("2026-02-05T00:00:00.000Z"),
    deadlineMissedAt: null,
    cancelledAt: null,
    createdAt: new Date("2026-02-01T00:00:00.000Z"),
    updatedAt: new Date("2026-02-01T00:00:00.000Z"),
    ...overrides,
  };
}

function setup() {
  const repository = new FakeOrdersRepository();
  const pricing = createPricing();
  let now = FIXED_NOW;
  const clock = { now: () => now };
  let nextId = 0;
  const idSource = {
    next: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
  };
  const orders = createOrders({ repository, pricing, clock, idSource });
  return {
    repository,
    orders,
    setNow: (value: Date) => {
      now = value;
    },
  };
}

async function completeDraft(runtime: ReturnType<typeof setup>) {
  const draft = await runtime.orders.createDraft(CUSTOMER_PHONE);
  return runtime.orders.updateDraft(draft.id, {
    university: "دانشگاه علوم پزشکی تهران",
    degree: "professional_doctorate",
    major: "medicine",
    title: "بررسی نقش هوش مصنوعی در آموزش پزشکی",
    rush: true,
  });
}

describe("spec-02-ticket-03 Orders recordDepositSettled guard", () => {
  it("moves a complete Draft to Awaiting Acceptance while preserving details, quote, and Active Order slot", async () => {
    const runtime = setup();
    const draft = await completeDraft(runtime);
    runtime.setNow(SETTLED_NOW);

    const settled = await runtime.orders.recordDepositSettled(draft.id);

    expect(settled.id).toBe(draft.id);
    expect(settled.state).toBe("awaiting_acceptance");
    expect(settled.university).toBe("دانشگاه علوم پزشکی تهران");
    expect(settled.degree).toBe("professional_doctorate");
    expect(settled.major).toBe("medicine");
    expect(settled.title).toBe("بررسی نقش هوش مصنوعی در آموزش پزشکی");
    expect(settled.rush).toBe(true);
    expect(settled.totalStars).toBe(950);
    expect(settled.depositStars).toBe(475);
    expect(settled.finalPaymentStars).toBe(475);
    expect(settled.declarationAcceptedAt).toEqual(FIXED_NOW);
    expect(settled.createdAt).toEqual(FIXED_NOW);
    expect(settled.acceptedAt).toBeNull();
    expect(settled.deadlineAt).toBeNull();
    expect(settled.updatedAt).toEqual(SETTLED_NOW);

    expect(await runtime.orders.get(draft.id)).toEqual(settled);
    expect((await runtime.orders.findActiveForCustomer(CUSTOMER_PHONE))?.id).toBe(draft.id);
    await expect(runtime.orders.createDraft(CUSTOMER_PHONE)).rejects.toMatchObject({
      code: "ORDER_ACTIVE_EXISTS",
    });
  });

  it("rejects an incomplete Draft with ORDER_INCOMPLETE and leaves it in Draft", async () => {
    const runtime = setup();
    const draft = await runtime.orders.createDraft(CUSTOMER_PHONE);
    await runtime.orders.updateDraft(draft.id, { university: "دانشگاه تهران" });

    await expect(runtime.orders.recordDepositSettled(draft.id)).rejects.toMatchObject({
      code: "ORDER_INCOMPLETE",
    });

    const reread = await runtime.orders.get(draft.id);
    expect(reread?.state).toBe("draft");
    expect(reread?.totalStars).toBeNull();
  });

  for (const state of ALL_STATES.filter((value) => value !== "draft")) {
    it(`rejects recordDepositSettled from ${state} with INVALID_STATE_TRANSITION and no state change`, async () => {
      const runtime = setup();
      const seeded = makeOrder({
        id: `order-${state}`,
        state,
        customerPhone: CUSTOMER_PHONE,
        cancelledAt: state === "cancelled" ? FIXED_NOW : null,
        acceptedAt: ["in_progress", "awaiting_final_payment", "delivered", "in_revision"].includes(state)
          ? new Date("2026-02-02T00:00:00.000Z")
          : null,
        deadlineAt: ["in_progress", "awaiting_final_payment", "delivered", "in_revision"].includes(state)
          ? new Date("2026-02-09T00:00:00.000Z")
          : null,
      });
      runtime.repository.seed(seeded);

      await expect(runtime.orders.recordDepositSettled(seeded.id)).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
      });

      expect(await runtime.orders.get(seeded.id)).toEqual(seeded);
    });
  }
});
