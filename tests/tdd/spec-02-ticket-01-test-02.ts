import { describe, expect, it } from "vitest";
import { createOrders, createPricing } from "../../src/modules/ordering/index";

const ACTIVE_STATES = ["draft", "awaiting_acceptance", "in_progress", "awaiting_final_payment"];
const ALL_STATES = [...ACTIVE_STATES, "delivered", "in_revision", "cancelled"];
const MAJORS_BY_DEGREE: Record<string, string[]> = {
  professional_doctorate: ["medicine", "dentistry", "pharmacy"],
  clinical_specialty_doctorate: ["internal_medicine", "general_surgery"],
};

const FIXED_NOW = new Date("2026-03-01T09:30:00.000Z");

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
    customerPhone: "+989120000001",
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
  const clock = { now: () => FIXED_NOW };
  let nextId = 0;
  const idSource = {
    next: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
  };
  const orders = createOrders({ repository, pricing, clock, idSource });
  return { repository, orders, clock, idSource };
}

describe("spec-02-ticket-01 Orders guarded Draft operations", () => {
  it("creates a Draft Order with fixed service, declaration acceptance time, and nullable Draft details", async () => {
    const { orders, clock } = setup();
    const phone = "+989121234567";

    const order = await orders.createDraft(phone);

    expect(order.customerPhone).toBe(phone);
    expect(order.service).toBe("proposal_writing");
    expect(order.state).toBe("draft");
    expect(order.declarationAcceptedAt).toEqual(clock.now());
    expect(order.university).toBeNull();
    expect(order.degree).toBeNull();
    expect(order.major).toBeNull();
    expect(order.title).toBeNull();
    expect(order.rush).toBeNull();
    expect(order.totalStars).toBeNull();
    expect(order.depositStars).toBeNull();
    expect(order.finalPaymentStars).toBeNull();
  });

  it("rejects a second Draft while the Customer already has an Active Order, with ORDER_ACTIVE_EXISTS", async () => {
    const { orders } = setup();
    const phone = "+989121234567";
    await orders.createDraft(phone);

    await expect(orders.createDraft(phone)).rejects.toMatchObject({
      code: "ORDER_ACTIVE_EXISTS",
    });
    expect(await orders.listForCustomer(phone)).toHaveLength(1);
  });

  for (const state of ACTIVE_STATES) {
    it(`treats ${state} as occupying the Active Order slot`, async () => {
      const { orders, repository } = setup();
      const phone = `+9891200001${String(ACTIVE_STATES.indexOf(state)).padStart(2, "0")}`;
      repository.seed(makeOrder({ id: `seed-${state}`, customerPhone: phone, state }));

      const active = await orders.findActiveForCustomer(phone);
      expect(active?.id).toBe(`seed-${state}`);
      await expect(orders.createDraft(phone)).rejects.toMatchObject({
        code: "ORDER_ACTIVE_EXISTS",
      });
    });
  }

  for (const state of ["delivered", "in_revision", "cancelled"]) {
    it(`does not treat ${state} as occupying the Active Order slot`, async () => {
      const { orders, repository } = setup();
      const phone = `+9891200002${String(["delivered", "in_revision", "cancelled"].indexOf(state)).padStart(2, "0")}`;
      repository.seed(
        makeOrder({
          id: `seed-${state}`,
          customerPhone: phone,
          state,
          cancelledAt: state === "cancelled" ? new Date("2026-02-03T00:00:00.000Z") : null,
        }),
      );

      expect(await orders.findActiveForCustomer(phone)).toBeNull();
      const created = await orders.createDraft(phone);
      expect(created.state).toBe("draft");
      expect(created.customerPhone).toBe(phone);
    });
  }

  it("rejects empty and over-200-character University with INVALID_INPUT while accepting exactly 200 characters", async () => {
    const { orders } = setup();
    const order = await orders.createDraft("+989121234567");

    await expect(orders.updateDraft(order.id, { university: "" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(
      orders.updateDraft(order.id, { university: "x".repeat(201) }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    const accepted = await orders.updateDraft(order.id, { university: "x".repeat(200) });
    expect(accepted.university).toBe("x".repeat(200));
  });

  it("rejects empty and over-500-character Title with INVALID_INPUT while accepting exactly 500 characters", async () => {
    const { orders } = setup();
    const order = await orders.createDraft("+989121234567");

    await expect(orders.updateDraft(order.id, { title: "" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(
      orders.updateDraft(order.id, { title: "ع".repeat(501) }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    const accepted = await orders.updateDraft(order.id, { title: "ع".repeat(500) });
    expect(accepted.title).toHaveLength(500);
  });

  it("stores Degree and Major codes and rejects a Major outside the chosen Degree with INVALID_INPUT", async () => {
    const { orders } = setup();
    const order = await orders.createDraft("+989121234567");

    const withDegree = await orders.updateDraft(order.id, {
      degree: "professional_doctorate",
    });
    expect(withDegree.degree).toBe("professional_doctorate");

    await expect(
      orders.updateDraft(order.id, { major: "internal_medicine" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      orders.updateDraft(order.id, { major: "general_surgery" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect((await orders.get(order.id))?.major).toBeNull();

    const withMajor = await orders.updateDraft(order.id, { major: "medicine" });
    expect(withMajor.major).toBe("medicine");

    const clinicalOrder = await orders.createDraft("+989120000999");
    await orders.updateDraft(clinicalOrder.id, { degree: "clinical_specialty_doctorate" });
    await expect(
      orders.updateDraft(clinicalOrder.id, { major: "dentistry" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const clinicalWithMajor = await orders.updateDraft(clinicalOrder.id, {
      major: "general_surgery",
    });
    expect(clinicalWithMajor.major).toBe("general_surgery");
  });

  it("persists partial intake values on the Draft and freezes the quote only once Degree, Major, Title, and Rush are present", async () => {
    const { orders } = setup();
    const order = await orders.createDraft("+989121234567");

    const afterUniversity = await orders.updateDraft(order.id, { university: "دانشگاه علوم پزشکی تهران" });
    expect(afterUniversity.university).toBe("دانشگاه علوم پزشکی تهران");
    expect(afterUniversity.degree).toBeNull();
    expect(afterUniversity.totalStars).toBeNull();

    const afterDegree = await orders.updateDraft(order.id, { degree: "professional_doctorate" });
    expect(afterDegree.totalStars).toBeNull();

    const afterMajor = await orders.updateDraft(order.id, { major: "medicine" });
    expect(afterMajor.totalStars).toBeNull();

    const afterTitle = await orders.updateDraft(order.id, { title: "عنوان پیشنهادی" });
    expect(afterTitle.totalStars).toBeNull();

    const afterRush = await orders.updateDraft(order.id, { rush: true });
    expect(afterRush.rush).toBe(true);
    expect(afterRush.totalStars).toBe(950);
    expect(afterRush.depositStars).toBe(475);
    expect(afterRush.finalPaymentStars).toBe(475);

    const reread = await orders.get(order.id);
    expect(reread?.university).toBe("دانشگاه علوم پزشکی تهران");
    expect(reread?.title).toBe("عنوان پیشنهادی");
    expect(reread?.totalStars).toBe(950);
    expect(reread?.depositStars).toBe(475);
    expect(reread?.finalPaymentStars).toBe(475);
  });
});
