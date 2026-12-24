export type Degree =
  | "clinical_subspecialty_doctorate"
  | "clinical_specialty_doctorate"
  | "professional_doctorate"
  | "phd"
  | "masters";

export type LegacyDegree = Extract<
  Degree,
  "professional_doctorate" | "clinical_specialty_doctorate"
>;

export type Major = string;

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
  clinical_subspecialty_doctorate: "دکتری فوق تخصصی بالینی",
  clinical_specialty_doctorate: "دکتری تخصصی بالینی",
  professional_doctorate: "دکتری حرفه‌ای",
  phd: "PhD",
  masters: "کارشناسی ارشد",
};

export const DEGREE_ORDER = Object.keys(DEGREE_LABELS) as Degree[];

export const LEGACY_DEGREE_ORDER: readonly LegacyDegree[] = [
  "professional_doctorate",
  "clinical_specialty_doctorate",
];

export const MAJOR_LABELS: Record<string, string> = {
  medicine: "پزشکی",
  dentistry: "دندان پزشکی",
  pharmacy: "داروسازی",
  internal_medicine: "بیماری‌های داخلی",
  general_surgery: "جراحی عمومی",
};

export const MAJORS_BY_DEGREE: Record<LegacyDegree, readonly Major[]> = {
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
  isIntakePaused(): Promise<boolean>;
  usesExpandedPricing(): Promise<boolean>;
  enabledDegrees(): Promise<Degree[]>;
  lock?(orderId: string): Promise<Order | null>;
  updateDraft(orderId: string, patch: DraftPatch): Promise<Order>;
  offerOptions(orderId: string): Promise<PriceOptions>;
  choose(
    orderId: string,
    shownVersion: number,
    rush: boolean,
    expectedDegree?: Degree,
  ): Promise<PricingChoice<Order>>;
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
  lockById?(orderId: string): Promise<Order | null>;
  getById(orderId: string): Promise<Order | null>;
  listAll(): Promise<Order[]>;
  listByCustomer(customerPhone: string): Promise<Order[]>;
  findActiveByCustomer(customerPhone: string): Promise<Order | null>;
}

export interface PriceVersion {
  version: number;
  professionalBase: number;
  clinicalBase: number;
  subspecialtyBase?: number;
  phdBase?: number;
  mastersBase?: number;
  subspecialtyEnabled?: boolean;
  clinicalEnabled?: boolean;
  professionalEnabled?: boolean;
  phdEnabled?: boolean;
  mastersEnabled?: boolean;
  rushSurcharge: number;
  revisionFee: number;
  publishedAt: Date;
  managerChatId: string | null;
  formId: string | null;
}

export interface PricingRepository {
  getCurrent(): Promise<PriceVersion | null>;
  getVersion(version: number): Promise<PriceVersion | null>;
  lockCurrentForUpdate(): Promise<PriceVersion | null>;
  lockCurrentForShare?(): Promise<PriceVersion | null>;
  findByFormId(formId: string): Promise<PriceVersion | null>;
  listVersions(): Promise<PriceVersion[]>;
  commitPublication(version: PriceVersion): Promise<void>;
  transaction?<T>(work: (repository: PricingRepository) => Promise<T>): Promise<T>;
}

export interface VersionedQuote extends Quote {
  version: number;
}

export interface PriceOptions {
  version: number;
  standard: number;
  rushTotal: number;
}

export interface RevisionFeeAssessment {
  feeStars: number;
  feeVersion: number;
}

export type PricingChoice<T> =
  | { kind: "bound"; value: T }
  | { kind: "changed"; options: PriceOptions };

export interface PriceList {
  professionalBase: number;
  clinicalBase: number;
  subspecialtyBase?: number;
  phdBase?: number;
  mastersBase?: number;
  subspecialtyEnabled?: boolean;
  clinicalEnabled?: boolean;
  professionalEnabled?: boolean;
  phdEnabled?: boolean;
  mastersEnabled?: boolean;
  rushSurcharge: number;
  revisionFee: number;
}

export interface InvoiceLimits {
  minStars: number;
  maxStars: number;
}

export type PriceListField = keyof PriceList;
export type PriceListErrors = Partial<Record<PriceListField, string>>;

export interface PricingEditor {
  current: PriceVersion;
  versions: PriceVersion[];
}

export interface Pricing {
  quote(input: { degree: Degree; rush: boolean }): Quote | Promise<Quote>;
  quoteVersion(input: {
    degree: Degree;
    rush: boolean;
  }): VersionedQuote | Promise<VersionedQuote>;
  options(degree: Degree): Promise<PriceOptions>;
  enabledDegrees(): Promise<Degree[]>;
  bind(
    degree: Degree,
    shownVersion: number,
    rush: boolean,
  ): Promise<PricingChoice<VersionedQuote>>;
  getCurrent(): Promise<PriceVersion | null>;
  getVersion(version: number): Promise<PriceVersion | null>;
  getIntakeStatus(): Promise<{ paused: boolean; expanded: boolean }>;
  assessRevisionFee(): Promise<RevisionFeeAssessment>;
  editor(): Promise<PricingEditor>;
  publish(
    manager: { chatId: string },
    formId: string,
    prices: PriceList,
  ): Promise<PriceVersion>;
  priceErrors(prices: PriceList): PriceListErrors;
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

const DEGREE_PRICE_FIELDS: Record<
  Degree,
  { base: keyof PriceVersion; enabled: keyof PriceVersion }
> = {
  clinical_subspecialty_doctorate: {
    base: "subspecialtyBase",
    enabled: "subspecialtyEnabled",
  },
  clinical_specialty_doctorate: {
    base: "clinicalBase",
    enabled: "clinicalEnabled",
  },
  professional_doctorate: {
    base: "professionalBase",
    enabled: "professionalEnabled",
  },
  phd: { base: "phdBase", enabled: "phdEnabled" },
  masters: { base: "mastersBase", enabled: "mastersEnabled" },
};

function isExpandedVersion(version: PriceVersion): boolean {
  return version.subspecialtyBase !== undefined;
}

function baseForDegree(version: PriceVersion, degree: Degree): number {
  if (!Object.hasOwn(DEGREE_LABELS, degree)) {
    throw new DomainError("INVALID_INPUT", "مقطع تحصیلی معتبر نیست.");
  }
  const fields = DEGREE_PRICE_FIELDS[degree];
  const base = version[fields.base];
  if (typeof base !== "number" || !Number.isSafeInteger(base) || base <= 0) {
    throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
  }
  return base;
}

function degreeEnabledInVersion(version: PriceVersion, degree: Degree): boolean {
  if (!Object.hasOwn(DEGREE_LABELS, degree)) return false;
  if (!isExpandedVersion(version)) {
    return (LEGACY_DEGREE_ORDER as readonly string[]).includes(degree);
  }
  const fields = DEGREE_PRICE_FIELDS[degree];
  return version[fields.enabled] === true;
}

function enabledDegreesForVersion(version: PriceVersion): Degree[] {
  if (!isExpandedVersion(version)) return [...LEGACY_DEGREE_ORDER];
  const degrees: Degree[] = [];
  for (const degree of DEGREE_ORDER) {
    const fields = DEGREE_PRICE_FIELDS[degree];
    if (version[fields.enabled] !== true) continue;
    const base = version[fields.base];
    if (typeof base !== "number" || !Number.isSafeInteger(base) || base <= 0) {
      throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
    }
    degrees.push(degree);
  }
  return degrees;
}

function optionsFromVersion(
  version: PriceVersion,
  degree: Degree,
): PriceOptions {
  const standard = baseForDegree(version, degree);
  return {
    version: version.version,
    standard,
    rushTotal: standard + version.rushSurcharge,
  };
}

function boundQuote(options: PriceOptions, rush: boolean): VersionedQuote {
  const totalStars = rush ? options.rushTotal : options.standard;
  const half = totalStars / 2;
  return {
    version: options.version,
    totalStars,
    depositStars: half,
    finalPaymentStars: half,
  };
}

function quoteFromVersion(
  version: PriceVersion,
  { degree, rush }: { degree: Degree; rush: boolean },
): Quote {
  const base = baseForDegree(version, degree);
  const totalStars = base + (rush ? version.rushSurcharge : 0);
  const half = totalStars / 2;
  return { totalStars, depositStars: half, finalPaymentStars: half };
}

const DEFAULT_INVOICE_LIMITS: InvoiceLimits = {
  minStars: 1,
  maxStars: 10_000,
};

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isExpandedPriceList(prices: PriceList): boolean {
  return (
    prices.subspecialtyBase !== undefined ||
    prices.phdBase !== undefined ||
    prices.mastersBase !== undefined ||
    prices.subspecialtyEnabled !== undefined ||
    prices.clinicalEnabled !== undefined ||
    prices.professionalEnabled !== undefined ||
    prices.phdEnabled !== undefined ||
    prices.mastersEnabled !== undefined
  );
}

function validateExpandedPriceList(
  prices: PriceList,
  limits: InvoiceLimits,
): PriceListErrors {
  const errors: PriceListErrors = {};
  const validBase = (value: unknown) =>
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value % 2 === 0;
  const validSurcharge = (value: unknown) =>
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value % 2 === 0;
  const validFee = (value: unknown) =>
    typeof value === "number" && Number.isSafeInteger(value) && value > 0;
  const inLimits = (value: number) =>
    value >= limits.minStars && value <= limits.maxStars;
  const bases = [
    ["subspecialtyBase", prices.subspecialtyBase],
    ["clinicalBase", prices.clinicalBase],
    ["professionalBase", prices.professionalBase],
    ["phdBase", prices.phdBase],
    ["mastersBase", prices.mastersBase],
  ] as const;

  for (const [field, base] of bases) {
    if (typeof base !== "number" || !validBase(base)) {
      errors[field] = "مبلغ پایه باید عددی زوج و بزرگ‌تر از صفر باشد.";
    } else if (!inLimits(base / 2)) {
      errors[field] = "مبلغ پایه با محدودهٔ مجاز پرداخت تلگرام سازگار نیست.";
    }
  }
  if (!validSurcharge(prices.rushSurcharge)) {
    errors.rushSurcharge = "هزینهٔ اضافی سفارش فوری باید عددی زوج و نامنفی باشد.";
  }
  if (!validFee(prices.revisionFee)) {
    errors.revisionFee = "هزینهٔ بازنگری باید عددی بزرگ‌تر از صفر باشد.";
  }
  const switches = [
    ["subspecialtyEnabled", prices.subspecialtyEnabled],
    ["clinicalEnabled", prices.clinicalEnabled],
    ["professionalEnabled", prices.professionalEnabled],
    ["phdEnabled", prices.phdEnabled],
    ["mastersEnabled", prices.mastersEnabled],
  ] as const;
  for (const [field, enabled] of switches) {
    if (typeof enabled !== "boolean") {
      errors[field] = "وضعیت فعال بودن مقطع تحصیلی باید مشخص باشد.";
    }
  }
  if (validSurcharge(prices.rushSurcharge)) {
    for (const [, base] of bases) {
      if (typeof base !== "number" || !validBase(base)) continue;
      const total = base + prices.rushSurcharge;
      if (!Number.isSafeInteger(total)) {
        errors.rushSurcharge =
          "مجموع مبلغ پایه و هزینهٔ اضافی بیش از حد مجاز است.";
        continue;
      }
      if (!inLimits(total / 2)) {
        errors.rushSurcharge =
          "هزینهٔ اضافی سفارش فوری با محدودهٔ مجاز پرداخت تلگرام سازگار نیست.";
      }
    }
  }
  if (validFee(prices.revisionFee) && !inLimits(prices.revisionFee)) {
    errors.revisionFee = "هزینهٔ بازنگری با محدودهٔ مجاز پرداخت تلگرام سازگار نیست.";
  }
  return errors;
}

export function validatePriceList(
  prices: PriceList,
  limits: InvoiceLimits,
): PriceListErrors {
  if (isExpandedPriceList(prices)) {
    return validateExpandedPriceList(prices, limits);
  }
  const errors: PriceListErrors = {};
  const validBase = (value: number) =>
    Number.isSafeInteger(value) && value > 0 && value % 2 === 0;
  const validSurcharge = (value: number) =>
    Number.isSafeInteger(value) && value >= 0 && value % 2 === 0;
  const validFee = (value: number) => Number.isSafeInteger(value) && value > 0;
  const inLimits = (value: number) =>
    value >= limits.minStars && value <= limits.maxStars;

  if (!validBase(prices.professionalBase)) {
    errors.professionalBase = "مبلغ پایه باید عددی زوج و بزرگ‌تر از صفر باشد.";
  }
  if (!validBase(prices.clinicalBase)) {
    errors.clinicalBase = "مبلغ پایه باید عددی زوج و بزرگ‌تر از صفر باشد.";
  }
  if (!validSurcharge(prices.rushSurcharge)) {
    errors.rushSurcharge = "هزینهٔ اضافی سفارش فوری باید عددی زوج و نامنفی باشد.";
  }
  if (!validFee(prices.revisionFee)) {
    errors.revisionFee = "هزینهٔ بازنگری باید عددی بزرگ‌تر از صفر باشد.";
  }

  const degrees: Array<["professionalBase" | "clinicalBase", number]> = [
    ["professionalBase", prices.professionalBase],
    ["clinicalBase", prices.clinicalBase],
  ];
  for (const [field, base] of degrees) {
    if (!validBase(base)) continue;
    if (!inLimits(base / 2)) {
      errors[field] = "مبلغ پایه با محدودهٔ مجاز پرداخت تلگرام سازگار نیست.";
    }
  }

  if (
    validBase(prices.professionalBase) &&
    validBase(prices.clinicalBase) &&
    validSurcharge(prices.rushSurcharge)
  ) {
    for (const [, base] of degrees) {
      const total = base + prices.rushSurcharge;
      if (!Number.isSafeInteger(total)) {
        errors.rushSurcharge =
          "مجموع مبلغ پایه و هزینهٔ اضافی بیش از حد مجاز است.";
        continue;
      }
      if (!inLimits(total / 2)) {
        errors.rushSurcharge =
          "هزینهٔ اضافی سفارش فوری با محدودهٔ مجاز پرداخت تلگرام سازگار نیست.";
      }
    }
  }

  if (validFee(prices.revisionFee) && !inLimits(prices.revisionFee)) {
    errors.revisionFee = "هزینهٔ بازنگری با محدودهٔ مجاز پرداخت تلگرام سازگار نیست.";
  }

  return errors;
}

export interface PricingOptions {
  repository: PricingRepository;
  clock?: { now(): Date };
  invoiceLimits?: InvoiceLimits;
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
      async options(degree) {
        return optionsFromVersion(VERSION_ONE, degree);
      },
      async enabledDegrees() {
        return [...LEGACY_DEGREE_ORDER];
      },
      async bind(degree, shownVersion, rush) {
        const current = optionsFromVersion(VERSION_ONE, degree);
        const displayed =
          shownVersion === VERSION_ONE.version ? current : null;
        if (
          !displayed ||
          displayed.standard !== current.standard ||
          displayed.rushTotal !== current.rushTotal
        ) {
          return { kind: "changed", options: current };
        }
        return { kind: "bound", value: boundQuote(current, rush) };
      },
      async getCurrent() {
        return structuredClone(VERSION_ONE);
      },
      async getVersion(version) {
        return version === 1 ? structuredClone(VERSION_ONE) : null;
      },
      async getIntakeStatus() {
        return { paused: false, expanded: false };
      },
      async assessRevisionFee() {
        return {
          feeStars: VERSION_ONE.revisionFee,
          feeVersion: VERSION_ONE.version,
        };
      },
      async editor() {
        return {
          current: structuredClone(VERSION_ONE),
          versions: [structuredClone(VERSION_ONE)],
        };
      },
      async publish() {
        throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
      },
      priceErrors(prices) {
        return validatePriceList(prices, DEFAULT_INVOICE_LIMITS);
      },
    };
  }

  const { repository } = options;
  const clock = options.clock ?? { now: () => new Date() };
  const invoiceLimits = options.invoiceLimits ?? DEFAULT_INVOICE_LIMITS;
  let publicationTail: Promise<void> = Promise.resolve();
  async function currentVersion(): Promise<PriceVersion> {
    const current = await repository.getCurrent();
    if (!current) {
      throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
    }
    return current;
  }
  async function currentVersionShared(): Promise<PriceVersion> {
    const pointer =
      typeof repository.lockCurrentForShare === "function"
        ? await repository.lockCurrentForShare()
        : await repository.getCurrent();
    if (!pointer) {
      throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
    }
    const current = await repository.getVersion(pointer.version);
    if (!current) {
      throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
    }
    return current;
  }
  async function resolveDegreeOptions(
    pointer: PriceVersion,
    degree: Degree,
  ): Promise<PriceOptions> {
    if (!Object.hasOwn(DEGREE_LABELS, degree)) {
      throw new DomainError("INVALID_INPUT", "مقطع تحصیلی معتبر نیست.");
    }
    if (degreeEnabledInVersion(pointer, degree)) {
      return optionsFromVersion(pointer, degree);
    }
    const versions = await repository.listVersions();
    const source = versions
      .filter(
        (row) =>
          row.version <= pointer.version &&
          degreeEnabledInVersion(row, degree),
      )
      .sort((left, right) => right.version - left.version)[0];
    if (!source) {
      throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
    }
    return optionsFromVersion(source, degree);
  }
  async function getIntakeStatus(): Promise<{ paused: boolean; expanded: boolean }> {
    const current = await currentVersionShared();
    const expanded = current.subspecialtyBase !== undefined;
    const paused =
      expanded &&
      current.subspecialtyEnabled === false &&
      current.clinicalEnabled === false &&
      current.professionalEnabled === false &&
      current.phdEnabled === false &&
      current.mastersEnabled === false;
    return { paused, expanded };
  }
  async function quoteVersion(input: {
    degree: Degree;
    rush: boolean;
  }): Promise<VersionedQuote> {
    const current = await currentVersion();
    return { version: current.version, ...quoteFromVersion(current, input) };
  }
  async function priceOptions(degree: Degree): Promise<PriceOptions> {
    const pointer =
      typeof repository.lockCurrentForShare === "function"
        ? await repository.lockCurrentForShare()
        : await repository.getCurrent();
    if (!pointer) {
      throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
    }
    return resolveDegreeOptions(pointer, degree);
  }
  async function enabledDegrees(): Promise<Degree[]> {
    const current = await currentVersionShared();
    return enabledDegreesForVersion(current);
  }
  async function bind(
    degree: Degree,
    shownVersion: number,
    rush: boolean,
  ): Promise<PricingChoice<VersionedQuote>> {
    const current =
      typeof repository.lockCurrentForShare === "function"
        ? await repository.lockCurrentForShare()
        : await repository.getCurrent();
    if (!current) {
      throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
    }
    const currentOptions = await resolveDegreeOptions(current, degree);
    const shown = await repository.getVersion(shownVersion);
    if (!shown) return { kind: "changed", options: currentOptions };
    const displayed = optionsFromVersion(shown, degree);
    if (
      displayed.standard !== currentOptions.standard ||
      displayed.rushTotal !== currentOptions.rushTotal
    ) {
      return { kind: "changed", options: currentOptions };
    }
    return { kind: "bound", value: boundQuote(currentOptions, rush) };
  }
  async function publish(
    manager: { chatId: string },
    formId: string,
    prices: PriceList,
  ): Promise<PriceVersion> {
    const errors = validatePriceList(prices, invoiceLimits);
    if (Object.keys(errors).length > 0) {
      throw new DomainError("INVALID_PRICE_LIST", "فهرست قیمت‌ها نامعتبر است.");
    }
    if (typeof manager?.chatId !== "string" || manager.chatId.length === 0) {
      throw new DomainError("INVALID_INPUT", "شناسهٔ مدیر نامعتبر است.");
    }
    if (!UUID_V4_RE.test(formId)) {
      throw new DomainError("INVALID_INPUT", "شناسهٔ فرم نامعتبر است.");
    }

    const run = async (repo: PricingRepository): Promise<PriceVersion> => {
      const current = await repo.lockCurrentForUpdate();
      if (!current) {
        throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
      }
      const expanded = isExpandedPriceList(prices);
      const existing = await repo.findByFormId(formId);
      if (existing) {
        const same =
          existing.managerChatId === manager.chatId &&
          existing.professionalBase === prices.professionalBase &&
          existing.clinicalBase === prices.clinicalBase &&
          existing.rushSurcharge === prices.rushSurcharge &&
          existing.revisionFee === prices.revisionFee &&
          (!expanded ||
            (existing.subspecialtyBase === prices.subspecialtyBase &&
              existing.phdBase === prices.phdBase &&
              existing.mastersBase === prices.mastersBase &&
              existing.subspecialtyEnabled === prices.subspecialtyEnabled &&
              existing.clinicalEnabled === prices.clinicalEnabled &&
              existing.professionalEnabled === prices.professionalEnabled &&
              existing.phdEnabled === prices.phdEnabled &&
              existing.mastersEnabled === prices.mastersEnabled));
        if (same) return existing;
        throw new DomainError(
          "PRICE_FORM_CONFLICT",
          "این فرم قبلاً با مقادیر متفاوتی ثبت شده است.",
        );
      }
      const expandedFields = expanded
        ? {
            subspecialtyBase: prices.subspecialtyBase as number,
            phdBase: prices.phdBase as number,
            mastersBase: prices.mastersBase as number,
            subspecialtyEnabled: prices.subspecialtyEnabled as boolean,
            clinicalEnabled: prices.clinicalEnabled as boolean,
            professionalEnabled: prices.professionalEnabled as boolean,
            phdEnabled: prices.phdEnabled as boolean,
            mastersEnabled: prices.mastersEnabled as boolean,
          }
        : {};
      const next: PriceVersion = {
        version: current.version + 1,
        professionalBase: prices.professionalBase,
        clinicalBase: prices.clinicalBase,
        ...expandedFields,
        rushSurcharge: prices.rushSurcharge,
        revisionFee: prices.revisionFee,
        publishedAt: clock.now(),
        managerChatId: manager.chatId,
        formId,
      };
      await repo.commitPublication(next);
      return next;
    };

    const previous = publicationTail;
    let release!: () => void;
    publicationTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      if (repository.transaction) return await repository.transaction(run);
      return await run(repository);
    } finally {
      release();
    }
  }
  return {
    async quote(input) {
      const { version: _version, ...quote } = await quoteVersion(input);
      return quote;
    },
    quoteVersion,
    options: priceOptions,
    enabledDegrees,
    bind,
    getCurrent() {
      return repository.getCurrent();
    },
    getVersion(version) {
      return repository.getVersion(version);
    },
    getIntakeStatus,
    async assessRevisionFee() {
      const current =
        typeof repository.lockCurrentForShare === "function"
          ? await repository.lockCurrentForShare()
          : await repository.getCurrent();
      if (!current) {
        throw new DomainError("PRICING_UNAVAILABLE", "قیمت‌ها در دسترس نیستند.");
      }
      return {
        feeStars: current.revisionFee,
        feeVersion: current.version,
      };
    },
    async editor() {
      const current = await currentVersion();
      const versions = await repository.listVersions();
      return {
        current,
        versions: [...versions].sort((left, right) => right.version - left.version),
      };
    },
    publish,
    priceErrors(prices) {
      return validatePriceList(prices, invoiceLimits);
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
  const choiceLocks = new Map<string, Promise<void>>();

  async function withOrderChoiceLock<T>(
    orderId: string,
    task: () => Promise<T>,
  ): Promise<T> {
    const previous = choiceLocks.get(orderId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const next = previous.then(() => current);
    choiceLocks.set(orderId, next);
    await previous;
    try {
      return await task();
    } finally {
      release();
      const settled = next.then(
        () => undefined,
        () => undefined,
      );
      if (choiceLocks.get(orderId) === next) {
        choiceLocks.set(orderId, settled);
      }
    }
  }

  function assertCompleteUnquotedDraft(order: Order): void {
    if (order.state !== "draft") {
      throw new DomainError(
        "INVALID_STATE_TRANSITION",
        "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
      );
    }
    if (
      order.university === null ||
      order.degree === null ||
      order.major === null ||
      order.title === null
    ) {
      throw new DomainError(
        "ORDER_INCOMPLETE",
        "سفارش شما هنوز کامل نشده است و قابل پرداخت نیست.",
      );
    }
    if (
      order.rush !== null ||
      order.quoteVersion !== null ||
      order.totalStars !== null ||
      order.depositStars !== null ||
      order.finalPaymentStars !== null
    ) {
      throw new DomainError(
        "INVALID_STATE_TRANSITION",
        "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
      );
    }
  }

  return {
    lock(orderId) {
      return typeof repository.lockById === "function"
        ? repository.lockById(orderId)
        : repository.getById(orderId);
    },

    async isIntakePaused() {
      const status = await pricing.getIntakeStatus();
      return status.paused;
    },

    async usesExpandedPricing() {
      const current = await pricing.getCurrent();
      return current?.subspecialtyBase !== undefined;
    },

    async enabledDegrees() {
      return pricing.enabledDegrees();
    },

    async createDraft(customerPhone) {
      const status = await pricing.getIntakeStatus();
      if (status.paused) {
        throw new DomainError(
          "SHOP_PAUSED",
          "ثبت سفارش جدید موقتاً متوقف است.",
        );
      }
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

      const normalizedPatch = { ...patch };
      if (typeof normalizedPatch.university === "string") {
        normalizedPatch.university = normalizedPatch.university.trim();
      }
      if (typeof normalizedPatch.major === "string") {
        normalizedPatch.major = normalizedPatch.major.trim();
      }
      if (
        normalizedPatch.degree !== undefined &&
        normalizedPatch.degree !== null
      ) {
        if (!Object.hasOwn(DEGREE_LABELS, normalizedPatch.degree)) {
          throw invalid("مقطع تحصیلی");
        }
        const enabled = await pricing.enabledDegrees();
        if (!(enabled as string[]).includes(normalizedPatch.degree)) {
          throw new DomainError(
            "DEGREE_DISABLED",
            "این مقطع تحصیلی در حال حاضر فعال نیست.",
          );
        }
      }
      const next: Order = { ...existing, ...normalizedPatch, updatedAt: clock.now() };
      const current = await pricing.getCurrent();
      const expanded =
        current === null || current.subspecialtyBase !== undefined;
      validateDraft(next, expanded);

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

    async offerOptions(orderId) {
      const existing = await repository.getById(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      assertCompleteUnquotedDraft(existing);
      return pricing.options(existing.degree!);
    },

    async choose(orderId, shownVersion, rush, expectedDegree) {
      return withOrderChoiceLock(orderId, async () => {
        const existing =
          typeof repository.lockById === "function"
            ? await repository.lockById(orderId)
            : await repository.getById(orderId);
        if (!existing) {
          throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
        }
        assertCompleteUnquotedDraft(existing);
        if (expectedDegree !== undefined && existing.degree !== expectedDegree) {
          throw new DomainError(
            "STALE_OFFER",
            "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
          );
        }
        const decision = await pricing.bind(
          existing.degree!,
          shownVersion,
          rush,
        );
        if (decision.kind === "changed") return decision;
        const quote = decision.value;
        const next: Order = {
          ...existing,
          rush,
          quoteVersion: quote.version,
          totalStars: quote.totalStars,
          depositStars: quote.depositStars,
          finalPaymentStars: quote.finalPaymentStars,
          updatedAt: clock.now(),
        };
        const current = await pricing.getCurrent();
        validateDraft(
          next,
          current === null || current.subspecialtyBase !== undefined,
        );
        if (repository.updateIfState) {
          const updated = await repository.updateIfState(next, "draft");
          if (!updated) {
            throw new DomainError(
              "INVALID_STATE_TRANSITION",
              "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
            );
          }
        } else {
          await repository.update(next);
        }
        return { kind: "bound", value: next };
      });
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

function validateDraft(order: Order, expanded: boolean): void {
  if (order.university !== null) {
    if (
      typeof order.university !== "string" ||
      order.university.trim() === "" ||
      [...order.university].length > 200
    ) {
      throw invalid("نام دانشگاه");
    }
  }

  if (order.title !== null) {
    if (typeof order.title !== "string" || order.title.trim() === "" || order.title.length > 500) {
      throw invalid("عنوان پروپوزال");
    }
  }

  if (order.degree !== null) {
    if (
      typeof order.degree !== "string" ||
      !Object.hasOwn(DEGREE_LABELS, order.degree) ||
      (!expanded && !Object.hasOwn(MAJORS_BY_DEGREE, order.degree))
    ) {
      throw invalid("مقطع تحصیلی");
    }
  }

  if (order.major !== null) {
    if (expanded) {
      if (
        typeof order.major !== "string" ||
        order.major.trim() === "" ||
        [...order.major].length > 200
      ) {
        throw invalid("رشتهٔ تحصیلی");
      }
    } else if (
      order.degree === null ||
      !Object.hasOwn(MAJORS_BY_DEGREE, order.degree) ||
      !MAJORS_BY_DEGREE[order.degree as LegacyDegree].includes(order.major)
    ) {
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
