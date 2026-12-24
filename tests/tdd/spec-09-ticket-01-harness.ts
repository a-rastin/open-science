import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createPricing } from "../../src/modules/ordering/index";
import {
  DEFAULT_IP,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  MANAGER_CHAT_ID,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cookieValue,
  createClock,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
} from "./spec-03-ticket-02-harness";
import { FakeIdSource } from "./spec-03-ticket-01-harness";

export {
  DEFAULT_IP,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  FakeIdSource,
  MANAGER_CHAT_ID,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cookieValue,
  createClock,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
};

export const PRICE_NOW = new Date("2026-05-01T09:00:00.000Z");
export const ORDINARY_XTR_LIMITS = { minStars: 1, maxStars: 10_000 } as const;

export const SPEC_09_DEGREES = [
  {
    degree: "clinical_subspecialty_doctorate",
    label: "دکتری فوق تخصصی بالینی",
    prefix: "subspecialty",
    freshBase: 1000,
  },
  {
    degree: "clinical_specialty_doctorate",
    label: "دکتری تخصصی بالینی",
    prefix: "clinical",
    freshBase: 900,
  },
  {
    degree: "professional_doctorate",
    label: "دکتری حرفه‌ای",
    prefix: "professional",
    freshBase: 800,
  },
  {
    degree: "phd",
    label: "PhD",
    prefix: "phd",
    freshBase: 800,
  },
  {
    degree: "masters",
    label: "کارشناسی ارشد",
    prefix: "masters",
    freshBase: 700,
  },
] as const;

export const DEGREE_PREFIXES = SPEC_09_DEGREES.map((entry) => entry.prefix);
export const AMOUNT_FIELDS = [
  ...DEGREE_PREFIXES.map((prefix) => `${prefix}_base`),
  "rush_surcharge",
  "revision_fee",
] as const;

export interface LegacyPriceVersionRow {
  version: number;
  professionalBase: number;
  clinicalBase: number;
  rushSurcharge: number;
  revisionFee: number;
  publishedAt: Date;
  managerChatId: string | null;
  formId: string | null;
}

export interface ExpandedPriceVersionRow extends LegacyPriceVersionRow {
  subspecialtyBase: number;
  phdBase: number;
  mastersBase: number;
  subspecialtyEnabled: boolean;
  clinicalEnabled: boolean;
  professionalEnabled: boolean;
  phdEnabled: boolean;
  mastersEnabled: boolean;
}

export type PriceVersionRow = LegacyPriceVersionRow | ExpandedPriceVersionRow;

export const LEGACY_VERSION_ONE: LegacyPriceVersionRow = {
  version: 1,
  professionalBase: 800,
  clinicalBase: 1000,
  rushSurcharge: 150,
  revisionFee: 100,
  publishedAt: new Date("2026-01-15T10:00:00.000Z"),
  managerChatId: null,
  formId: null,
};

export function makeExpandedVersion(
  version: number,
  overrides: Partial<ExpandedPriceVersionRow> = {},
): ExpandedPriceVersionRow {
  return {
    version,
    subspecialtyBase: 1000,
    clinicalBase: 900,
    professionalBase: 800,
    phdBase: 800,
    mastersBase: 700,
    subspecialtyEnabled: true,
    clinicalEnabled: true,
    professionalEnabled: true,
    phdEnabled: true,
    mastersEnabled: true,
    rushSurcharge: 150,
    revisionFee: 100,
    publishedAt: new Date("2026-01-15T10:00:00.000Z"),
    managerChatId: null,
    formId: null,
    ...overrides,
  };
}

export const FRESH_VERSION_ONE = makeExpandedVersion(1);

export function makeLegacyVersion(
  version: number,
  overrides: Partial<LegacyPriceVersionRow> = {},
): LegacyPriceVersionRow {
  return { ...LEGACY_VERSION_ONE, version, ...overrides };
}

export function makeMigratedExpandedVersion(
  legacy: LegacyPriceVersionRow,
  version: number,
  overrides: Partial<ExpandedPriceVersionRow> = {},
): ExpandedPriceVersionRow {
  return makeExpandedVersion(version, {
    professionalBase: legacy.professionalBase,
    clinicalBase: legacy.clinicalBase,
    subspecialtyBase: 1000,
    phdBase: 800,
    mastersBase: 700,
    subspecialtyEnabled: true,
    clinicalEnabled: true,
    professionalEnabled: true,
    phdEnabled: true,
    mastersEnabled: true,
    rushSurcharge: legacy.rushSurcharge,
    revisionFee: legacy.revisionFee,
    publishedAt: new Date("2026-03-01T10:00:00.000Z"),
    managerChatId: null,
    formId: null,
    ...overrides,
  });
}

export class Spec09PricingRepository {
  versions = new Map<number, PriceVersionRow>();
  currentVersion: number | null = null;

  seedVersion(row: PriceVersionRow) {
    this.versions.set(row.version, structuredClone(row));
  }

  setCurrent(version: number | null) {
    this.currentVersion = version;
  }

  private clone<T>(value: T): T {
    return structuredClone(value);
  }

  async getCurrent(): Promise<PriceVersionRow | null> {
    if (this.currentVersion === null) return null;
    return this.getVersion(this.currentVersion);
  }

  async getVersion(version: number): Promise<PriceVersionRow | null> {
    const row = this.versions.get(version);
    return row ? this.clone(row) : null;
  }

  async listVersions(): Promise<PriceVersionRow[]> {
    return [...this.versions.values()]
      .sort((left, right) => right.version - left.version)
      .map((row) => this.clone(row));
  }

  async lockCurrentForUpdate(): Promise<PriceVersionRow | null> {
    return this.getCurrent();
  }

  async lockCurrentForShare(): Promise<PriceVersionRow | null> {
    return this.getCurrent();
  }

  async findByFormId(formId: string): Promise<PriceVersionRow | null> {
    for (const row of this.versions.values()) {
      if (row.formId === formId) return this.clone(row);
    }
    return null;
  }

  async commitPublication(version: PriceVersionRow): Promise<void> {
    if (this.versions.has(version.version)) {
      throw new Error("duplicate price version");
    }
    this.versions.set(version.version, this.clone(version));
    this.currentVersion = version.version;
  }
}

export class FakeSpec09Gateway {
  messages: any[] = [];

  constructor(private readonly _neverInvoice = false) {}

  async sendMessage(input: any) {
    this.messages.push(structuredClone(input));
    return { messageId: this.messages.length };
  }

  async createInvoiceLink(): Promise<never> {
    throw new Error("price inspection must not call the Telegram Gateway");
  }

  async sendDocument(): Promise<never> {
    throw new Error("price inspection must not send documents");
  }

  async answerPreCheckoutQuery(): Promise<never> {
    throw new Error("price inspection must not answer pre-checkout queries");
  }

  async answerCallbackQuery(): Promise<never> {
    throw new Error("price inspection must not answer callback queries");
  }

  async refundStarPayment(): Promise<never> {
    throw new Error("price inspection must not refund payments");
  }
}

export interface Spec09WorldOptions {
  rows?: PriceVersionRow[];
  currentVersion?: number | null;
  initialNow?: Date;
}

export function createSpec09World(options: Spec09WorldOptions = {}) {
  const config = parseConfig({ ...VALID_ENV });
  const repository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? PRICE_NOW);
  const idSource = new FakeIdSource();
  const oneTimeCodeSource = new FakeOneTimeCodeSource();
  const gateway = new FakeSpec09Gateway();
  const managerAuth = createManagerAuthentication({
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const pricingRepository = new Spec09PricingRepository();
  if (options.rows !== undefined) {
    for (const row of options.rows) pricingRepository.seedVersion(row);
    pricingRepository.setCurrent(options.currentVersion ?? null);
  } else {
    pricingRepository.seedVersion(FRESH_VERSION_ONE);
    pricingRepository.setCurrent(FRESH_VERSION_ONE.version);
  }
  const pricing = createPricing({
    repository: pricingRepository,
    clock,
    invoiceLimits: ORDINARY_XTR_LIMITS,
  } as any);
  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
    pricing,
  } as any);
  return {
    app,
    config,
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    gateway,
    managerAuth,
    pricingRepository,
    pricing,
  };
}

export async function loginSpec09World(options: Spec09WorldOptions = {}) {
  const world = createSpec09World(options);
  const login = await loginViaHttp(world as any);
  return {
    world,
    login,
    cookie: `${SESSION_COOKIE}=${login.rawSessionToken}`,
  };
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function persianDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

export function toAsciiDigits(value: string): string {
  return Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? -1;
    if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
    if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
    return character;
  }).join("");
}

export function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function stripTags(value: string): string {
  return decodeHtml(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function htmlAttribute(tag: string, name: string): string | null {
  const match = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  ).exec(tag);
  if (!match) return null;
  return decodeHtml(match[1] ?? match[2] ?? match[3] ?? "");
}

export interface ParsedInput {
  name: string;
  tag: string;
  type: string | null;
  value: string;
  inputmode: string | null;
  checked: boolean;
}

export function parseInputs(body: string): Record<string, ParsedInput[]> {
  const result: Record<string, ParsedInput[]> = {};
  for (const match of body.matchAll(/<input\b[^>]*>/gi)) {
    const tag = match[0];
    const name = htmlAttribute(tag, "name");
    if (!name) continue;
    const input: ParsedInput = {
      name,
      tag,
      type: htmlAttribute(tag, "type"),
      value: htmlAttribute(tag, "value") ?? "",
      inputmode: htmlAttribute(tag, "inputmode"),
      checked: /\bchecked\b/i.test(tag),
    };
    (result[name] ??= []).push(input);
  }
  return result;
}

export function extractEditorValues(body: string) {
  const inputs = parseInputs(body);
  const singleValue = (name: string) => {
    const found = inputs[name] ?? [];
    return found.length === 1 ? found[0].value : "";
  };
  const amounts = Object.fromEntries(
    AMOUNT_FIELDS.map((field) => [field, singleValue(field)]),
  ) as Record<(typeof AMOUNT_FIELDS)[number], string>;
  const enabled = Object.fromEntries(
    DEGREE_PREFIXES.map((prefix) => {
      const name = `${prefix}_enabled`;
      const radios = inputs[name] ?? [];
      const selected = radios.filter((radio) => radio.checked);
      return [prefix, { radios, value: selected[0]?.value ?? null }];
    }),
  ) as Record<
    (typeof DEGREE_PREFIXES)[number],
    { radios: ParsedInput[]; value: string | null }
  >;
  return {
    inputs,
    formId: singleValue("form_id"),
    csrfToken: singleValue("csrf_token"),
    amounts,
    enabled,
  };
}

export interface HistoryRow {
  version: number;
  raw: string;
  text: string;
}

export function parseHistoryRows(body: string): HistoryRow[] {
  const rows: HistoryRow[] = [];
  for (const match of body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const raw = match[0];
    const text = stripTags(raw);
    const versionMatch = /نسخهٔ\s*([0-9\u06f0-\u06f9\u0660-\u0669]+)/.exec(text);
    if (!versionMatch) continue;
    if (!/ستاره/.test(text)) continue;
    const version = Number(toAsciiDigits(versionMatch[1]));
    if (!Number.isInteger(version) || version <= 0) continue;
    rows.push({ version, raw, text });
  }
  return rows;
}

export async function fetchPricesPage(
  world: { app: any },
  rawSessionToken: string,
  url: string = "/manager/prices",
) {
  const response = await getWithSession(world.app, url, rawSessionToken);
  const body: string = response.body ?? "";
  const rows = response.statusCode === 200 ? parseHistoryRows(body) : [];
  return {
    response,
    url,
    body,
    rows,
    versions: rows.map((row) => row.version),
    form:
      response.statusCode === 200 && body.includes('name="form_id"')
        ? extractEditorValues(body)
        : null,
  };
}

export const UNAVAILABLE_PATTERN = /(در دسترس نیست|نامشخص|ناموجود)/;

export function expectUnavailableNear(
  text: string,
  label: string,
  distance: number = 180,
): void {
  let fromIndex = 0;
  while (true) {
    const index = text.indexOf(label, fromIndex);
    if (index === -1) break;
    const window = text.slice(index, index + distance);
    if (UNAVAILABLE_PATTERN.test(window)) return;
    fromIndex = index + label.length;
  }
  throw new Error(
    `expected "${label}" to be visibly followed by an unavailable marker in: ${text}`,
  );
}
