import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createPricing } from "../../src/modules/ordering/index";
import {
  FakePricingRepository as BaseFakePricingRepository,
  VERSION_ONE,
  type PriceVersionRow,
} from "./spec-08-ticket-01-harness";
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
  setCookieLines,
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
  setCookieLines,
};
export { VERSION_ONE };
export type { PriceVersionRow };

export const PRICE_NOW = new Date("2026-04-15T12:30:00.000Z");
export const FAKE_INVOICE_LIMITS = { minStars: 10, maxStars: 500 } as const;
export const DEFAULT_INVOICE_LIMITS = { minStars: 1, maxStars: 10_000 } as const;
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CommitFailure = "before" | "afterInsert";

export class FakePricingRepository extends BaseFakePricingRepository {
  events: string[] = [];
  failNextCommit: CommitFailure | null = null;

  snapshot() {
    return {
      versions: new Map(
        [...this.versions.entries()].map(([version, row]) => [
          version,
          structuredClone(row),
        ]),
      ),
      currentVersion: this.currentVersion,
    };
  }

  restore(snapshot: ReturnType<FakePricingRepository["snapshot"]>) {
    this.versions = new Map(
      [...snapshot.versions.entries()].map(([version, row]) => [
        version,
        structuredClone(row),
      ]),
    );
    this.currentVersion = snapshot.currentVersion;
  }

  async lockCurrentForUpdate(): Promise<PriceVersionRow | null> {
    this.events.push("lockCurrentForUpdate");
    if (this.currentVersion === null) return null;
    return this.getVersion(this.currentVersion);
  }

  async findByFormId(formId: string): Promise<PriceVersionRow | null> {
    this.events.push(`findByFormId:${formId}`);
    for (const row of this.versions.values()) {
      if (row.formId === formId) return structuredClone(row);
    }
    return null;
  }

  async listVersions(): Promise<PriceVersionRow[]> {
    this.events.push("listVersions");
    return [...this.versions.values()]
      .sort((left, right) => right.version - left.version)
      .map((row) => structuredClone(row));
  }

  async commitPublication(version: PriceVersionRow): Promise<void> {
    this.events.push(`commitPublication:${version.version}`);
    const snapshot = this.snapshot();
    try {
      if (this.failNextCommit === "before") {
        this.failNextCommit = null;
        throw new Error("simulated price publication failure");
      }
      if (this.versions.has(version.version)) {
        throw new Error("duplicate price version");
      }
      this.versions.set(version.version, structuredClone(version));
      if (this.failNextCommit === "afterInsert") {
        this.failNextCommit = null;
        throw new Error("simulated price publication failure");
      }
      this.currentVersion = version.version;
    } catch (error) {
      this.restore(snapshot);
      throw error;
    }
  }
}

export class FakePriceGateway {
  messages: any[] = [];
  invoiceLinks: any[] = [];
  invoiceLimits: { minStars: number; maxStars: number };
  invoiceLimitsSource =
    "https://core.telegram.org/bots/api#createinvoicelink";

  constructor(limits: { minStars: number; maxStars: number } = FAKE_INVOICE_LIMITS) {
    this.invoiceLimits = { ...limits };
  }

  async sendMessage(input: any) {
    this.messages.push(structuredClone(input));
    return { messageId: this.messages.length };
  }

  async createInvoiceLink(input: any): Promise<string> {
    this.invoiceLinks.push(structuredClone(input));
    throw new Error("price publication must not call the Telegram Gateway");
  }

  async sendDocument(): Promise<never> {
    throw new Error("price publication must not send documents");
  }

  async answerPreCheckoutQuery(): Promise<never> {
    throw new Error("price publication must not answer pre-checkout queries");
  }

  async answerCallbackQuery(): Promise<never> {
    throw new Error("price publication must not answer callback queries");
  }

  async refundStarPayment(): Promise<never> {
    throw new Error("price publication must not refund payments");
  }
}

export function forbiddenOrders(): any {
  const fail = async () => {
    throw new Error("price publication must not lock or touch Orders");
  };
  return new Proxy(
    {},
    {
      get: () => fail,
    },
  );
}

export function forbiddenRevisions(): any {
  const fail = async () => {
    throw new Error("price publication must not lock or touch Revision Requests");
  };
  return new Proxy(
    {},
    {
      get: () => fail,
    },
  );
}

export interface PriceWorldOptions {
  invoiceLimits?: { minStars: number; maxStars: number };
  initialNow?: Date;
  seedVersionOne?: boolean;
  orders?: any;
  revisions?: any;
}

export function createPriceWorld(options: PriceWorldOptions = {}) {
  const config = parseConfig({ ...VALID_ENV });
  const repository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? PRICE_NOW);
  const idSource = new FakeIdSource();
  const oneTimeCodeSource = new FakeOneTimeCodeSource();
  const gateway = new FakePriceGateway(
    options.invoiceLimits ?? FAKE_INVOICE_LIMITS,
  );
  const managerAuth = createManagerAuthentication({
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const pricingRepository = new FakePricingRepository(
    options.seedVersionOne !== false,
  );
  const pricing = createPricing({
    repository: pricingRepository,
    clock,
    invoiceLimits: options.invoiceLimits ?? FAKE_INVOICE_LIMITS,
  } as any);
  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
    pricing,
    orders: options.orders,
    revisions: options.revisions,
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

export async function loginPriceWorld(options: PriceWorldOptions = {}) {
  const world = createPriceWorld(options);
  const login = await loginViaHttp(world as any);
  return {
    world,
    login,
    cookie: `${SESSION_COOKIE}=${login.rawSessionToken}`,
  };
}

export function createPricingFor(
  repository: FakePricingRepository,
  options: {
    clock?: { now(): Date };
    invoiceLimits?: { minStars: number; maxStars: number };
  } = {},
) {
  return createPricing({
    repository,
    clock: options.clock ?? createClock(PRICE_NOW),
    invoiceLimits: options.invoiceLimits ?? DEFAULT_INVOICE_LIMITS,
  } as any) as any;
}

export function managerFor(chatId: string = MANAGER_CHAT_ID) {
  return {
    id: "00000000-0000-4000-8000-000000000777",
    tokenHash: "hashed-session-token",
    csrfToken: "csrf-token",
    createdAt: PRICE_NOW,
    expiresAt: new Date(PRICE_NOW.getTime() + 604_800 * 1000),
    chatId,
  };
}

export function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function persianDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function htmlAttribute(tag: string, name: string): string | null {
  const match = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  ).exec(tag);
  if (!match) return null;
  return decodeHtml(match[1] ?? match[2] ?? match[3] ?? "");
}

export interface PriceInput {
  name: string;
  tag: string;
  type: string | null;
  value: string;
  inputmode: string | null;
}

export function parseInputs(body: string): Record<string, PriceInput[]> {
  const result: Record<string, PriceInput[]> = {};
  for (const match of body.matchAll(/<input\b[^>]*>/gi)) {
    const tag = match[0];
    const name = htmlAttribute(tag, "name");
    if (!name) continue;
    const input: PriceInput = {
      name,
      tag,
      type: htmlAttribute(tag, "type"),
      value: htmlAttribute(tag, "value") ?? "",
      inputmode: htmlAttribute(tag, "inputmode"),
    };
    (result[name] ??= []).push(input);
  }
  return result;
}

export const PRICE_AMOUNT_FIELDS = [
  "professional_base",
  "clinical_base",
  "rush_surcharge",
  "revision_fee",
] as const;

export type PriceAmountField = (typeof PRICE_AMOUNT_FIELDS)[number];

export function extractPricesForm(body: string) {
  const inputs = parseInputs(body);
  const single = (name: string) => {
    const found = inputs[name] ?? [];
    if (found.length !== 1) {
      throw new Error(`expected exactly one input named ${name}, got ${found.length}`);
    }
    return found[0];
  };
  const amounts = Object.fromEntries(
    PRICE_AMOUNT_FIELDS.map((field) => [field, single(field).value]),
  ) as Record<PriceAmountField, string>;
  return {
    inputs,
    formId: single("form_id").value,
    csrfToken: single("csrf_token").value,
    amounts,
  };
}

export function postPricesRaw(
  world: { app: any },
  entries: Array<[string, string]>,
  options: { cookie?: string } = {},
) {
  return world.app.inject({
    method: "POST",
    url: "/manager/prices",
    remoteAddress: DEFAULT_IP,
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    payload: new URLSearchParams(entries).toString(),
  });
}

export function validPriceEntries(
  form: ReturnType<typeof extractPricesForm>,
  amounts: Partial<Record<PriceAmountField, string>> = {},
): Array<[string, string]> {
  return [
    ["form_id", form.formId],
    ["csrf_token", form.csrfToken],
    ["professional_base", amounts.professional_base ?? form.amounts.professional_base],
    ["clinical_base", amounts.clinical_base ?? form.amounts.clinical_base],
    ["rush_surcharge", amounts.rush_surcharge ?? form.amounts.rush_surcharge],
    ["revision_fee", amounts.revision_fee ?? form.amounts.revision_fee],
  ];
}

export async function getPricesForm(
  world: ReturnType<typeof createPriceWorld>,
  rawSessionToken: string,
) {
  const page = await getWithSession(
    world.app,
    "/manager/prices",
    rawSessionToken,
  );
  if (page.statusCode !== 200) {
    throw new Error(`expected price editor 200, got ${page.statusCode}`);
  }
  return { page, form: extractPricesForm(page.body) };
}

export async function followRedirect(
  app: any,
  response: any,
  rawSessionToken: string,
) {
  const location = header(response, "location");
  if (!location) throw new Error("redirect response is missing Location header");
  const target = new URL(location, "http://localhost");
  const cookies = new Map<string, string>();
  cookies.set(SESSION_COOKIE, rawSessionToken);
  for (const line of setCookieLines(response)) {
    const separator = line.indexOf("=");
    if (separator === -1) continue;
    const name = line.slice(0, separator).trim();
    const raw = line.slice(separator + 1).split(";")[0].trim();
    if (/Max-Age=0\b/i.test(line)) cookies.delete(name);
    else cookies.set(name, raw);
  }
  const cookie = [...cookies.entries()]
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  return app.inject({
    method: "GET",
    url: target.pathname + target.search,
    remoteAddress: DEFAULT_IP,
    headers: cookie ? { cookie } : {},
  });
}

export function fieldErrorTexts(body: string, field: string): string[] {
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const texts: string[] = [];
  for (const attribute of ["data-error-field", "data-field"]) {
    const regex = new RegExp(
      `<([a-z0-9]+)\\b[^>]*\\b${attribute}=["']${escaped}["'][^>]*>([\\s\\S]*?)<\\/\\1>`,
      "gi",
    );
    for (const match of body.matchAll(regex)) {
      const text = match[2].replace(/<[^>]+>/g, "").trim();
      if (text) texts.push(text);
    }
  }
  return texts;
}

export function expectNoPublication(
  repository: FakePricingRepository,
  expectedVersionCount = 1,
  expectedCurrent: number | null = 1,
) {
  if (repository.versions.size !== expectedVersionCount) {
    throw new Error(
      `expected ${expectedVersionCount} price versions, got ${repository.versions.size}`,
    );
  }
  if (repository.currentVersion !== expectedCurrent) {
    throw new Error(
      `expected current pricing version ${expectedCurrent}, got ${repository.currentVersion}`,
    );
  }
}