export type Degree = "professional_doctorate" | "clinical_specialty_doctorate";

export type Major =
  | "medicine"
  | "dentistry"
  | "pharmacy"
  | "internal_medicine"
  | "general_surgery";

export type OrderState =
  | "draft"
  | "awaiting_acceptance"
  | "in_progress"
  | "awaiting_final_payment"
  | "delivered"
  | "in_revision"
  | "cancelled";

export const SERVICE = "proposal_writing";

export const DEGREE_LABELS: Record<Degree, string> = {
  professional_doctorate: "دکتری حرفه‌ای",
  clinical_specialty_doctorate: "دکتری تخصصی بالینی",
};

export const MAJOR_LABELS: Record<Major, string> = {
  medicine: "پزشکی",
  dentistry: "دندان پزشکی",
  pharmacy: "داروسازی",
  internal_medicine: "بیماری‌های داخلی",
  general_surgery: "جراحی عمومی",
};

export const MAJORS_BY_DEGREE: Record<Degree, readonly Major[]> = {
  professional_doctorate: ["medicine", "dentistry", "pharmacy"],
  clinical_specialty_doctorate: ["internal_medicine", "general_surgery"],
};

export const ORDER_STATE_LABELS: Record<OrderState, string> = {
  draft: "پیش‌نویس",
  awaiting_acceptance: "در انتظار تأیید مدیر",
  in_progress: "در حال نگارش",
  awaiting_final_payment: "در انتظار تسویه",
  delivered: "تحویل‌شده",
  in_revision: "در حال بازنگری",
  cancelled: "لغوشده",
};

export class DomainError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export interface Quote {
  totalStars: number;
  depositStars: number;
  finalPaymentStars: number;
}

export interface Order {
  id: string;
  customerPhone: string;
  service: typeof SERVICE;
  state: OrderState;
  declarationAcceptedAt: Date;
  university: string | null;
  degree: Degree | null;
  major: Major | null;
  title: string | null;
  rush: boolean | null;
  quoteVersion: number | null;
  totalStars: number | null;
  depositStars: number | null;
  finalPaymentStars: number | null;
  acceptedAt: Date | null;
  deadlineAt: Date | null;
  readyAt: Date | null;
  deadlineMissedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DraftPatch {
  university?: string;
  degree?: Degree;
  major?: Major;
  title?: string;
  rush?: boolean;
}

export type OrderListFilter =
  | "awaiting_acceptance"
  | "active"
  | "delivered"
  | "cancelled";

const ACTIVE_ORDER_STATES: readonly OrderState[] = [
  "draft",
  "awaiting_acceptance",
  "in_progress",
  "awaiting_final_payment",
];

export const MANAGER_CANCELLABLE_STATES: readonly OrderState[] = [
  "draft",
  "awaiting_acceptance",
  "in_progress",
  "awaiting_final_payment",
];

export function isOrderOverdue(order: Order, now: Date): boolean {
  if (order.deadlineMissedAt !== null) return true;
  if (
    order.state !== "in_progress" &&
    order.state !== "awaiting_final_payment"
  ) {
    return false;
  }
  return order.deadlineAt !== null && now.getTime() > order.deadlineAt.getTime();
}

export interface Orders {
  createDraft(customerPhone: string): Promise<Order>;
  updateDraft(orderId: string, patch: DraftPatch): Promise<Order>;
  updateTitle(orderId: string, title: string): Promise<Order>;
  recordDepositSettled(orderId: string): Promise<Order>;
  accept(orderId: string): Promise<Order>;
  attachReadyDeliverable(orderId: string): Promise<Order>;
  recordFinalPayment(orderId: string): Promise<Order>;
  enterRevision(orderId: string): Promise<Order>;
  completeRevision(orderId: string): Promise<Order>;
  cancel(orderId: string, actor: "customer" | "manager"): Promise<Order>;
  markDeadlineMissed(orderId: string): Promise<void>;
  get(orderId: string): Promise<Order | null>;
  list(filter?: OrderListFilter): Promise<Order[]>;
  listForCustomer(customerPhone: string): Promise<Order[]>;
  findActiveForCustomer(customerPhone: string): Promise<Order | null>;
}

export interface OrdersRepository {
  insert(order: Order): Promise<void>;
  update(order: Order): Promise<void>;
  updateIfState?(order: Order, expectedState: OrderState): Promise<boolean>;
  getById(orderId: string): Promise<Order | null>;
  listAll(): Promise<Order[]>;
  listByCustomer(customerPhone: string): Promise<Order[]>;
  findActiveByCustomer(customerPhone: string): Promise<Order | null>;
}

export interface PriceVersion {
  version: number;
  professionalBase: number;
  clinicalBase: number;
  rushSurcharge: number;
  revisionFee: number;
  publishedAt: Date;
  managerChatId: string | null;
  formId: string | null;
}

export interface PricingRepository {
  getCurrent(): Promise<PriceVersion | null>;
  getVersion(version: number): Promise<PriceVersion | null>;
}

export interface VersionedQuote extends Quote {
  version: number;
}

export interface Pricing {
  quote(input: { degree: Degree; rush: boolean }): Quote | Promise<Quote>;
  quoteVersion(input: {
    degree: Degree;
    rush: boolean;
  }): VersionedQuote | Promise<VersionedQuote>;
  getCurrent(): Promise<PriceVersion | null>;
  getVersion(version: number): Promise<PriceVersion | null>;
}

const VERSION_ONE: PriceVersion = {
  version: 1,
  professionalBase: 800,
  clinicalBase: 1000,
  rushSurcharge: 150,
  revisionFee: 100,
  publishedAt: new Date("2026-01-15T10:00:00.000Z"),
  managerChatId: null,
  formId: null,
};

function quoteFromVersion(
  version: PriceVersion,
  { degree, rush }: { degree: Degree; rush: boolean },
): Quote {
  const base =
    degree === "professional_doctorate"
      ? version.professionalBase
      : degree === "clinical_specialty_doctorate"
        ? version.clinicalBase
        : null;
  if (base === null) {
    throw new DomainError("INVALID_INPUT", "مقطع تحصیلی معتبر نیست.");
  }
  const totalStars = base + (rush ? version.rushSurcharge : 0);
  const half = totalStars / 2;
  return { totalStars, depositStars: half, finalPaymentStars: half };
}

export interface PricingOptions {
  repository: PricingRepository;
  clock?: { now(): Date };
}

export function createPricing(options?: PricingOptions): Pricing {
  if (!options) {
    return {
      quote(input) {
        return quoteFromVersion(VERSION_ONE, input);
      },
      quoteVersion(input) {
        return { version: 1, ...quoteFromVersion(VERSION_ONE, input) };
      },
      async getCurrent() {
        return structuredClone(VERSION_ONE);
      },
      async getVersion(version) {
        return version === 1 ? structuredClone(VERSION_ONE) : null;
      },
    };
  }

  const { repository } = options;
  async function currentVersion(): Promise<PriceVersion> {
    const current = await repository.getCurrent();
    if (!current) {
      throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
    }
    return current;
  }
  async function quoteVersion(input: {
    degree: Degree;
    rush: boolean;
  }): Promise<VersionedQuote> {
    const current = await currentVersion();
    return { version: current.version, ...quoteFromVersion(current, input) };
  }
  return {
    async quote(input) {
      const { version: _version, ...quote } = await quoteVersion(input);
      return quote;
    },
    quoteVersion,
    getCurrent() {
      return repository.getCurrent();
    },
    getVersion(version) {
      return repository.getVersion(version);
    },
  };
}

export interface OrdersDependencies {
  repository: OrdersRepository;
  pricing: Pricing;
  clock: { now(): Date };
  idSource: { next(): string };
}

export function createOrders({ repository, pricing, clock, idSource }: OrdersDependencies): Orders {
  return {
    async createDraft(customerPhone) {
      const now = clock.now();
      const order: Order = {
        id: idSource.next(),
        customerPhone,
        service: SERVICE,
        state: "draft",
        declarationAcceptedAt: now,
        university: null,
        degree: null,
        major: null,
        title: null,
        rush: null,
        quoteVersion: null,
        totalStars: null,
        depositStars: null,
        finalPaymentStars: null,
        acceptedAt: null,
        deadlineAt: null,
        readyAt: null,
        deadlineMissedAt: null,
        cancelledAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await repository.insert(order);
      return order;
    },

    async updateDraft(orderId, patch) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      if (existing.state !== "draft") {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "اطلاعات سفارش فقط در حالت پیش‌نویس قابل ویرایش است.",
        );
      }

      const next: Order = { ...existing, ...patch, updatedAt: clock.now() };
      validateDraft(next);

      if (isComplete(next)) {
        const quote = await pricing.quoteVersion({ degree: next.degree, rush: next.rush });
        next.quoteVersion = quote.version;
        next.totalStars = quote.totalStars;
        next.depositStars = quote.depositStars;
        next.finalPaymentStars = quote.finalPaymentStars;
      }

      await repository.update(next);
      return next;
    },

    async updateTitle(orderId, title) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      if (existing.state !== "draft" && existing.state !== "awaiting_acceptance") {
        throw new DomainError(
          "TITLE_LOCKED",
          "عنوان سفارش پس از پذیرش مدیر قابل ویرایش نیست.",
        );
      }
      if (typeof title !== "string" || title.trim() === "" || title.length > 500) {
        throw invalid("عنوان پروپوزال");
      }
      const next: Order = { ...existing, title, updatedAt: clock.now() };
      await repository.update(next);
      return next;
    },

    async recordDepositSettled(orderId) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      if (existing.state !== "draft") {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "فقط سفارش پیش‌نویس می‌تواند با پرداخت پیش‌پرداخت به انتظار تأیید مدیر برود.",
        );
      }
      const complete =
        existing.university !== null &&
        existing.degree !== null &&
        existing.major !== null &&
        existing.title !== null &&
        typeof existing.rush === "boolean" &&
        existing.quoteVersion !== null &&
        existing.totalStars !== null &&
        existing.depositStars !== null &&
        existing.finalPaymentStars !== null;
      if (!complete) {
        throw new DomainError(
          "ORDER_INCOMPLETE",
          "سفارش شما هنوز کامل نشده است و قابل پرداخت نیست.",
        );
      }

      const next: Order = {
        ...existing,
        state: "awaiting_acceptance",
        updatedAt: clock.now(),
      };
      await repository.update(next);
      return next;
    },

    async accept(orderId) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      if (existing.state !== "awaiting_acceptance") {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
        );
      }
      const acceptedAt = clock.now();
      const deadlineAt = new Date(
        acceptedAt.getTime() + (existing.rush ? 3 : 7) * 24 * 60 * 60 * 1000,
      );
      const next: Order = {
        ...existing,
        state: "in_progress",
        acceptedAt,
        deadlineAt,
        updatedAt: acceptedAt,
      };
      if (repository.updateIfState) {
        const updated = await repository.updateIfState(next, "awaiting_acceptance");
        if (!updated) {
          throw new DomainError(
            "INVALID_STATE_TRANSITION",
            "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
          );
        }
      } else {
        await repository.update(next);
      }
      return next;
    },

    async attachReadyDeliverable(orderId) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      if (existing.state !== "in_progress") {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
        );
      }
      const now = clock.now();
      const next: Order = {
        ...existing,
        state: "awaiting_final_payment",
        readyAt: now,
        updatedAt: now,
      };
      if (repository.updateIfState) {
        const updated = await repository.updateIfState(next, "in_progress");
        if (!updated) {
          throw new DomainError(
            "INVALID_STATE_TRANSITION",
            "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
          );
        }
      } else {
        await repository.update(next);
      }
      return next;
    },

    async recordFinalPayment(orderId) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      if (existing.state !== "awaiting_final_payment") {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
        );
      }
      const next: Order = {
        ...existing,
        state: "delivered",
        updatedAt: clock.now(),
      };
      if (repository.updateIfState) {
        const updated = await repository.updateIfState(next, "awaiting_final_payment");
        if (!updated) {
          throw new DomainError(
            "INVALID_STATE_TRANSITION",
            "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
          );
        }
      } else {
        await repository.update(next);
      }
      return next;
    },

    async enterRevision(orderId) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      if (existing.state !== "delivered") {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
        );
      }
      const next: Order = {
        ...existing,
        state: "in_revision",
        updatedAt: clock.now(),
      };
      if (repository.updateIfState) {
        const updated = await repository.updateIfState(next, "delivered");
        if (!updated) {
          throw new DomainError(
            "INVALID_STATE_TRANSITION",
            "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
          );
        }
      } else {
        await repository.update(next);
      }
      return next;
    },

    async completeRevision(orderId) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      if (existing.state !== "in_revision") {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
        );
      }
      const next: Order = {
        ...existing,
        state: "delivered",
        updatedAt: clock.now(),
      };
      if (repository.updateIfState) {
        const updated = await repository.updateIfState(next, "in_revision");
        if (!updated) {
          throw new DomainError(
            "INVALID_STATE_TRANSITION",
            "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
          );
        }
      } else {
        await repository.update(next);
      }
      return next;
    },

    async cancel(orderId, actor) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      const allowed =
        actor === "customer"
          ? existing.state === "draft"
          : MANAGER_CANCELLABLE_STATES.includes(existing.state);
      if (!allowed) {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
        );
      }
      const now = clock.now();
      const next: Order = {
        ...existing,
        state: "cancelled",
        cancelledAt: now,
        updatedAt: now,
      };
      if (repository.updateIfState) {
        const updated = await repository.updateIfState(next, existing.state);
        if (!updated) {
          throw new DomainError(
            "INVALID_STATE_TRANSITION",
            "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
          );
        }
      } else {
        await repository.update(next);
      }
      return next;
    },

    async markDeadlineMissed(orderId) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      const now = clock.now();
      if (
        existing.deadlineMissedAt !== null ||
        (existing.state !== "in_progress" &&
          existing.state !== "awaiting_final_payment") ||
        existing.deadlineAt === null ||
        now.getTime() < existing.deadlineAt.getTime()
      ) {
        return;
      }
      const next: Order = {
        ...existing,
        deadlineMissedAt: now,
        updatedAt: now,
      };
      if (repository.updateIfState) {
        const updated = await repository.updateIfState(next, existing.state);
        if (!updated) {
          throw new DomainError(
            "INVALID_STATE_TRANSITION",
            "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
          );
        }
      } else {
        await repository.update(next);
      }
    },

    get(orderId) {
      return repository.getById(orderId);
    },

    async list(filter) {
      const orders = await repository.listAll();
      if (!filter) return orders;
      const states: readonly OrderState[] =
        filter === "active"
          ? ACTIVE_ORDER_STATES
          : filter === "awaiting_acceptance"
            ? ["awaiting_acceptance"]
            : filter === "delivered"
              ? ["delivered"]
              : ["cancelled"];
      return orders.filter((order) => states.includes(order.state));
    },

    listForCustomer(customerPhone) {
      return repository.listByCustomer(customerPhone);
    },

    findActiveForCustomer(customerPhone) {
      return repository.findActiveByCustomer(customerPhone);
    },
  };
}

function invalid(field: string): DomainError {
  return new DomainError("INVALID_INPUT", `${field} معتبر نیست.`);
}

function validateDraft(order: Order): void {
  if (order.university !== null) {
    if (typeof order.university !== "string" || order.university.trim() === "" || order.university.length > 200) {
      throw invalid("نام دانشگاه");
    }
  }

  if (order.title !== null) {
    if (typeof order.title !== "string" || order.title.trim() === "" || order.title.length > 500) {
      throw invalid("عنوان پروپوزال");
    }
  }

  if (order.degree !== null && !Object.hasOwn(MAJORS_BY_DEGREE, order.degree)) {
    throw invalid("مقطع تحصیلی");
  }

  if (order.major !== null) {
    if (order.degree === null || !MAJORS_BY_DEGREE[order.degree].includes(order.major)) {
      throw invalid("رشتهٔ تحصیلی");
    }
  }

  if (order.rush !== null && typeof order.rush !== "boolean") {
    throw invalid("انتخاب عجله");
  }
}

function isComplete(order: Order): order is Order & {
  degree: Degree;
  major: Major;
  title: string;
  rush: boolean;
} {
  return (
    order.degree !== null &&
    order.major !== null &&
    order.title !== null &&
    typeof order.rush === "boolean"
  );
}
