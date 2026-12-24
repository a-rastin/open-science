import {
  DEFAULT_INVOICE_LIMITS,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  VERSION_ONE,
  createPriceWorld,
  extractPricesForm,
  persianDigits,
  postPricesRaw,
  uuid,
  validPriceEntries,
  type PriceAmountField,
  type PriceVersionRow,
  type PriceWorldOptions,
} from "./spec-08-ticket-02-harness";
import {
  SESSION_COOKIE,
  authRefusal,
  getWithSession,
  header,
  loginViaHttp,
} from "./spec-03-ticket-02-harness";

export {
  DEFAULT_INVOICE_LIMITS,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  SESSION_COOKIE,
  VERSION_ONE,
  authRefusal,
  extractPricesForm,
  getWithSession,
  header,
  persianDigits,
  postPricesRaw,
  uuid,
  validPriceEntries,
  type PriceAmountField,
  type PriceVersionRow,
  type PriceWorldOptions,
};

export const HISTORY_PRICE_FIELDS: readonly PriceAmountField[] = [
  "professional_base",
  "clinical_base",
  "rush_surcharge",
  "revision_fee",
] as const;

export const HISTORY_PRICE_LABELS: Record<PriceAmountField, string> = {
  professional_base: "دکتری حرفه‌ای",
  clinical_base: "دکتری تخصصی بالینی",
  rush_surcharge: "هزینهٔ اضافی سفارش فوری",
  revision_fee: "هزینهٔ بازنگری",
};

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuidV4(value: string): boolean {
  return UUID_V4_RE.test(value);
}

export function toAsciiDigits(value: string): string {
  return Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? -1;
    if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
    if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
    return character;
  }).join("");
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripTags(value: string): string {
  return decodeHtml(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

export function createHistoryWorld(options: PriceWorldOptions = {}) {
  return createPriceWorld({
    invoiceLimits: DEFAULT_INVOICE_LIMITS,
    ...options,
  });
}

export async function loginHistoryWorld(options: PriceWorldOptions = {}) {
  const world = createHistoryWorld(options);
  const login = await loginViaHttp(world as any);
  return {
    world,
    login,
    cookie: `${SESSION_COOKIE}=${login.rawSessionToken}`,
  };
}

export function publicationFixture(
  version: number,
  overrides: Partial<PriceVersionRow> = {},
): PriceVersionRow {
  if (version === 1) {
    return { ...structuredClone(VERSION_ONE), ...overrides };
  }
  return {
    version,
    professionalBase: 200 + version * 2,
    clinicalBase: 300 + version * 2,
    rushSurcharge: 20 + version * 2,
    revisionFee: 100 + version,
    publishedAt: new Date(
      Date.UTC(2026, 3, 1, 8, 0, 0) + (version - 2) * 60_000,
    ),
    managerChatId: MANAGER_CHAT_ID,
    formId: uuid(1000 + version),
    ...overrides,
  };
}

export function seedPublications(
  world: { pricingRepository: any },
  count: number,
): PriceVersionRow[] {
  const rows: PriceVersionRow[] = [];
  for (let version = 2; version <= count; version += 1) {
    const row = publicationFixture(version);
    world.pricingRepository.seedVersion(row);
    rows.push(row);
  }
  world.pricingRepository.setCurrent(count);
  return rows;
}

export function versionFieldValues(
  row: PriceVersionRow,
): Record<PriceAmountField, string> {
  return {
    professional_base: persianDigits(row.professionalBase),
    clinical_base: persianDigits(row.clinicalBase),
    rush_surcharge: persianDigits(row.rushSurcharge),
    revision_fee: persianDigits(row.revisionFee),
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

export interface HistoryCursor {
  href: string;
  url: string;
  before: number;
}

export function parseHistoryCursors(body: string): HistoryCursor[] {
  const cursors: HistoryCursor[] = [];
  const seen = new Set<string>();
  for (const match of body.matchAll(/<a\b[^>]*>/gi)) {
    const tag = match[0];
    const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    if (!hrefMatch) continue;
    const href = decodeHtml(hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? "");
    const url = new URL(href, "http://localhost");
    if (url.pathname !== "/manager/prices") continue;
    const rawBefore = url.searchParams.get("before");
    if (rawBefore === null) continue;
    const digits = toAsciiDigits(rawBefore);
    if (!/^[1-9]\d*$/.test(digits)) continue;
    const key = url.pathname + url.search;
    if (seen.has(key)) continue;
    seen.add(key);
    cursors.push({
      href,
      url: url.pathname + url.search,
      before: Number(digits),
    });
  }
  return cursors;
}

export interface PricePage {
  response: any;
  url: string;
  body: string;
  rows: HistoryRow[];
  versions: number[];
  cursors: HistoryCursor[];
  form: ReturnType<typeof extractPricesForm> | null;
}

export async function fetchPricePage(
  world: { app: any },
  rawSessionToken: string,
  url: string = "/manager/prices",
): Promise<PricePage> {
  const response = await getWithSession(world.app, url, rawSessionToken);
  const body: string = response.body ?? "";
  const rows = response.statusCode === 200 ? parseHistoryRows(body) : [];
  return {
    response,
    url,
    body,
    rows,
    versions: rows.map((row) => row.version),
    cursors: response.statusCode === 200 ? parseHistoryCursors(body) : [],
    form:
      response.statusCode === 200 && body.includes('name="form_id"')
        ? extractPricesForm(body)
        : null,
  };
}

export async function collectHistoryPages(
  world: { app: any },
  rawSessionToken: string,
  startUrl: string = "/manager/prices",
  maxPages: number = 100,
): Promise<PricePage[]> {
  const pages: PricePage[] = [];
  let page = await fetchPricePage(world, rawSessionToken, startUrl);
  pages.push(page);
  const seenUrls = new Set([page.url]);
  while (page.rows.length > 0 && pages.length < maxPages) {
    const lastDisplayed = page.rows.at(-1)!.version;
    const cursor = page.cursors.find((entry) => entry.before === lastDisplayed);
    if (!cursor) break;
    if (seenUrls.has(cursor.url)) {
      throw new Error(`pagination repeated cursor ${cursor.url}`);
    }
    seenUrls.add(cursor.url);
    page = await fetchPricePage(world, rawSessionToken, cursor.url);
    pages.push(page);
  }
  return pages;
}

export function loseNextResponseAfterCommit(world: { pricingRepository: any }) {
  const repository = world.pricingRepository;
  const original = repository.commitPublication.bind(repository);
  let armed = true;
  repository.commitPublication = async (version: PriceVersionRow) => {
    await original(version);
    if (armed) {
      armed = false;
      repository.commitPublication = original;
      throw new Error("simulated lost dashboard response after commit");
    }
    return original(version);
  };
}

export async function postPricesAllowingLostResponse(
  world: { app: any },
  entries: Array<[string, string]>,
  options: { cookie?: string } = {},
) {
  try {
    const response = await postPricesRaw(world, entries, options);
    return { response, error: null as unknown };
  } catch (error) {
    return { response: null, error };
  }
}
