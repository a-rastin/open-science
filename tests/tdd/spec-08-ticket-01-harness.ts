import { createPricing, type Degree, type Order, type OrderState } from "../../src/modules/ordering/index";
import { createRevisions, type RevisionRequest } from "../../src/modules/revisions/index";
import { createConversationStore } from "../../src/app/adapters/postgres";

export const FIXED_NOW = new Date("2026-04-01T08:00:00.000Z");
export const SEEDED_PUBLISHED_AT = new Date("2026-01-15T10:00:00.000Z");

export interface PriceVersionRow {
  version: number;
  professionalBase: number;
  clinicalBase: number;
  rushSurcharge: number;
  revisionFee: number;
  publishedAt: Date;
  managerChatId: string | null;
  formId: string | null;
}

export const VERSION_ONE: PriceVersionRow = {
  version: 1,
  professionalBase: 800,
  clinicalBase: 1000,
  rushSurcharge: 150,
  revisionFee: 100,
  publishedAt: SEEDED_PUBLISHED_AT,
  managerChatId: null,
  formId: null,
};

// In-memory Pricing repository seeded exactly as the upgrade seeds version 1
// and points price_current at it.
export class FakePricingRepository {
  versions = new Map<number, PriceVersionRow>();
  currentVersion: number | null = 1;

  constructor(seedVersionOne = true) {
    if (seedVersionOne) this.versions.set(1, structuredClone(VERSION_ONE));
  }

  seedVersion(row: PriceVersionRow) {
    this.versions.set(row.version, structuredClone(row));
  }

  setCurrent(version: number | null) {
    this.currentVersion = version;
  }

  async getCurrent(): Promise<PriceVersionRow | null> {
    if (this.currentVersion === null) return null;
    return this.getVersion(this.currentVersion);
  }

  async getVersion(version: number): Promise<PriceVersionRow | null> {
    const row = this.versions.get(version);
    return row ? structuredClone(row) : null;
  }
}

export function createPricingFor(
  repository: FakePricingRepository,
  clock = { now: () => FIXED_NOW },
) {
  return createPricing({ repository, clock } as any);
}

export function makeOrder(overrides: Record<string, any> = {}): Order & {
  quoteVersion: number | null;
} {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    customerPhone: "+989120000101",
    service: "proposal_writing",
    state: "delivered",
    declarationAcceptedAt: new Date("2026-02-01T00:00:00.000Z"),
    university: "دانشگاه تهران",
    degree: "professional_doctorate",
    major: "medicine",
    title: "عنوان پیشنهادی",
    rush: true,
    quoteVersion: 1,
    totalStars: 950,
    depositStars: 475,
    finalPaymentStars: 475,
    acceptedAt: new Date("2026-02-02T00:00:00.000Z"),
    deadlineAt: new Date("2026-02-05T00:00:00.000Z"),
    readyAt: new Date("2026-02-04T00:00:00.000Z"),
    deadlineMissedAt: null,
    cancelledAt: null,
    createdAt: new Date("2026-02-01T00:00:00.000Z"),
    updatedAt: new Date("2026-02-01T00:00:00.000Z"),
    ...overrides,
  };
}

const ACTIVE_STATES: OrderState[] = [
  "draft",
  "awaiting_acceptance",
  "in_progress",
  "awaiting_final_payment",
];

const MAJORS_BY_DEGREE: Record<string, string[]> = {
  professional_doctorate: ["medicine", "dentistry", "pharmacy"],
  clinical_specialty_doctorate: ["internal_medicine", "general_surgery"],
};

function codedError(message: string, code: string): Error {
  const error = new Error(message);
  (error as any).code = code;
  return error;
}

// In-memory Ordering repository enforcing the design §5 quote invariant:
// Rush, quote version, total, and equal positive halves are all present or all
// absent, and only Draft or Cancelled may lack them.
export class FakeOrdersRepository {
  rows = new Map<string, any>();

  private validate(row: any) {
    if (row.service !== "proposal_writing") {
      throw new Error("orders.service must be fixed to proposal_writing");
    }
    if (row.degree != null && !(row.degree in MAJORS_BY_DEGREE)) {
      throw new Error("invalid degree");
    }
    if (
      row.major != null &&
      (!row.degree || !MAJORS_BY_DEGREE[row.degree]?.includes(row.major))
    ) {
      throw new Error("major must be valid for degree");
    }

    const sketch = [
      row.rush,
      row.quoteVersion,
      row.totalStars,
      row.depositStars,
      row.finalPaymentStars,
    ];
    const present = sketch.filter(
      (value) => value !== null && value !== undefined,
    ).length;
    if (present !== 0 && present !== 5) {
      throw codedError(
        "Rush, quoteVersion, totalStars, depositStars and finalPaymentStars must be all present or all absent",
        "ORDER_QUOTE_INCOMPLETE",
      );
    }
    if (present === 5) {
      if (typeof row.rush !== "boolean") {
        throw new Error("Rush must be boolean in a complete quote");
      }
      if (!Number.isInteger(row.quoteVersion) || row.quoteVersion <= 0) {
        throw new Error("quoteVersion must be a positive integer");
      }
      const amounts = [row.totalStars, row.depositStars, row.finalPaymentStars];
      if (amounts.some((value) => !Number.isInteger(value) || value <= 0)) {
        throw new Error("quote amounts must be positive whole Stars");
      }
      if (row.depositStars !== row.finalPaymentStars) {
        throw new Error("quote halves must be equal");
      }
      if (row.depositStars + row.finalPaymentStars !== row.totalStars) {
        throw new Error("quote halves must sum to total");
      }
    }

    if (row.state !== "draft" && row.state !== "cancelled") {
      if (present !== 5) {
        throw codedError(
          "Only Draft and Cancelled Orders may lack a complete quote",
          "ORDER_QUOTE_REQUIRED",
        );
      }
      for (const field of ["university", "degree", "major", "title"]) {
        if (row[field] === null || row[field] === undefined || row[field] === "") {
          throw new Error(`non-Draft Order requires ${field}`);
        }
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
        throw codedError(
          "سفارش فعال دیگری برای این مشتری وجود دارد.",
          "ORDER_ACTIVE_EXISTS",
        );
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

  async updateIfState(row: any, expectedState: OrderState) {
    const existing = this.rows.get(row.id);
    if (!existing || existing.state !== expectedState) return false;
    await this.update(row);
    return true;
  }

  async getById(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async listAll() {
    return [...this.rows.values()].map((row) => structuredClone(row));
  }

  async listByCustomer(customerPhone: string) {
    return [...this.rows.values()]
      .filter((row) => row.customerPhone === customerPhone)
      .map((row) => structuredClone(row));
  }

  async findActiveByCustomer(customerPhone: string) {
    for (const row of this.rows.values()) {
      if (
        row.customerPhone === customerPhone &&
        ACTIVE_STATES.includes(row.state)
      ) {
        return structuredClone(row);
      }
    }
    return null;
  }

  seed(row: any) {
    this.validate(row);
    this.rows.set(row.id, structuredClone(row));
  }

  seedRaw(row: any) {
    this.rows.set(row.id, structuredClone(row));
  }
}

export function makeRevision(
  overrides: Record<string, any> = {},
): RevisionRequest & { feeStars: number | null; feeVersion: number | null } {
  return {
    id: "00000000-0000-4000-8000-000000000201",
    orderId: "00000000-0000-4000-8000-000000000101",
    status: "submitted",
    contentText: "لطفاً بخش نتیجه را اصلاح کنید.",
    docxFileId: null,
    docxFileUniqueId: null,
    docxFileName: null,
    docxFileSize: null,
    docxUpdatedAt: null,
    feeRequired: true,
    feeStars: 100,
    feeVersion: 1,
    chargeKind: null,
    confirmedAt: null,
    fulfilledAt: null,
    withdrawnAt: null,
    turnaroundDeadlineAt: null,
    deadlineMissedAt: null,
    createdAt: new Date("2026-03-01T08:00:00.000Z"),
    updatedAt: new Date("2026-03-01T08:00:00.000Z"),
    ...overrides,
  };
}

// In-memory Revisions repository enforcing that a positive fee and its price
// version exist exactly when fee_required is true.
export class FakeRevisionsRepository {
  rows = new Map<string, any>();
  entitlements = new Map<string, any>();

  private validate(row: any) {
    if (row.feeRequired) {
      if (!Number.isInteger(row.feeStars) || row.feeStars <= 0) {
        throw codedError(
          "fee_required requires a positive fee_stars",
          "REVISION_FEE_INCOMPLETE",
        );
      }
      if (!Number.isInteger(row.feeVersion) || row.feeVersion <= 0) {
        throw codedError(
          "fee_required requires fee_version",
          "REVISION_FEE_INCOMPLETE",
        );
      }
    } else {
      if (row.feeStars !== null && row.feeStars !== undefined) {
        throw new Error("unassessed request must not have fee_stars");
      }
      if (row.feeVersion !== null && row.feeVersion !== undefined) {
        throw new Error("unassessed request must not have fee_version");
      }
    }
  }

  async insert(row: any) {
    this.validate(row);
    this.rows.set(row.id, structuredClone(row));
  }

  async update(row: any) {
    this.validate(row);
    this.rows.set(row.id, structuredClone(row));
  }

  async updateIfStatus(row: any, expectedStatus: string) {
    const existing = this.rows.get(row.id);
    if (!existing || existing.status !== expectedStatus) return false;
    await this.update(row);
    return true;
  }

  async getById(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async findActiveForOrder(orderId: string) {
    for (const row of this.rows.values()) {
      if (
        row.orderId === orderId &&
        (row.status === "submitted" || row.status === "confirmed")
      ) {
        return structuredClone(row);
      }
    }
    return null;
  }

  async listByOrder(orderId: string) {
    return [...this.rows.values()]
      .filter((row) => row.orderId === orderId)
      .map((row) => structuredClone(row));
  }

  async listAll() {
    return [...this.rows.values()].map((row) => structuredClone(row));
  }

  async getEntitlement(orderId: string) {
    const row = this.entitlements.get(orderId);
    return row ? structuredClone(row) : null;
  }

  async insertEntitlement(entitlement: any) {
    if (!this.entitlements.has(entitlement.orderId)) {
      this.entitlements.set(entitlement.orderId, structuredClone(entitlement));
    }
  }

  async spendEntitlement(orderId: string, spentAt: Date) {
    const row = this.entitlements.get(orderId);
    if (!row || row.freeRevisionSpentAt !== null) return false;
    row.freeRevisionSpentAt = spentAt;
    return true;
  }

  seed(row: any) {
    this.validate(row);
    this.rows.set(row.id, structuredClone(row));
  }
}

export class FakeDeliverables {
  firstDelivered = new Map<string, Date | null>();

  async firstDeliveredAt(orderId: string) {
    return this.firstDelivered.get(orderId) ?? null;
  }
}

export function createRevisionsFor(input: {
  revisionsRepository: FakeRevisionsRepository;
  orders: { get(orderId: string): Promise<Order | null> };
  deliverables: FakeDeliverables;
  pricing: any;
  clock?: { now(): Date };
  idSource?: { next(): string };
}) {
  let id = 0;
  return createRevisions({
    repository: input.revisionsRepository,
    orders: input.orders,
    deliverables: input.deliverables,
    pricing: input.pricing,
    clock: input.clock ?? { now: () => FIXED_NOW },
    idSource:
      input.idSource ?? {
        next: () =>
          `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
      },
  } as any);
}

export function makeOrderLookup(orders: Record<string, Order>) {
  return {
    async get(orderId: string) {
      return orders[orderId] ?? null;
    },
  };
}

export function makeClock(now = FIXED_NOW) {
  return { now: () => now };
}

export function makeIdSource(prefix = "00000000-0000-4000-8000-") {
  let counter = 100;
  return {
    next: () => `${prefix}${String(++counter).padStart(12, "0")}`,
  };
}

// In-memory PostgreSQL-shaped store for the ConversationStore adapter. It
// accepts the exact table columns the adapter queries and returns rows keyed
// by snake_case column names.
export class InMemoryConversationDatabase {
  rows = new Map<string, Record<string, unknown>>();

  seedRow(chatId: string, row: Record<string, unknown>) {
    this.rows.set(chatId, { chat_id: chatId, ...row });
  }

  async query(sql: string, params: unknown[] = []) {
    const normalized = sql.trim();
    if (/^SELECT/i.test(normalized)) {
      const chatId = String(params[0]);
      const row = this.rows.get(chatId);
      return { rows: row ? [structuredClone(row)] : [], rowCount: row ? 1 : 0 };
    }

    if (/^INSERT\s+INTO\s+bot_conversations/i.test(normalized)) {
      const columnMatch = normalized.match(
        /bot_conversations\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i,
      );
      if (!columnMatch) throw new Error(`unexpected INSERT: ${normalized}`);
      const columns = columnMatch[1].split(",").map((part) => part.trim());
      const existing = this.rows.get(String(params[0])) ?? {};
      const next: Record<string, unknown> = { ...existing };
      columns.forEach((column, index) => {
        next[column] = params[index];
      });
      this.rows.set(String(params[0]), next);
      return { rows: [], rowCount: 1 };
    }

    if (/^DELETE/i.test(normalized)) {
      const chatId = String(params[0]);
      this.rows.delete(chatId);
      return { rows: [], rowCount: 1 };
    }

    throw new Error(`unexpected SQL: ${normalized}`);
  }
}

export function createConversationStoreFor(
  db: InMemoryConversationDatabase,
  clock = makeClock(),
) {
  return createConversationStore(db as any, clock);
}

export type { Degree };
