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
  setCookieLines,
} from "./spec-03-ticket-02-harness";
import { FakeIdSource } from "./spec-03-ticket-01-harness";
import {
  AMOUNT_FIELDS,
  DEGREE_PREFIXES,
  FRESH_VERSION_ONE,
  LEGACY_VERSION_ONE,
  ORDINARY_XTR_LIMITS,
  PRICE_NOW,
  SPEC_09_DEGREES,
  FakeSpec09Gateway,
  Spec09PricingRepository,
  extractEditorValues,
  makeExpandedVersion,
  makeLegacyVersion,
  makeMigratedExpandedVersion,
  parseHistoryRows,
  parseInputs,
  persianDigits,
  stripTags,
  toAsciiDigits,
  uuid,
  type ExpandedPriceVersionRow,
  type LegacyPriceVersionRow,
  type PriceVersionRow,
} from "./spec-09-ticket-01-harness";

export {
  AMOUNT_FIELDS,
  DEFAULT_IP,
  DEGREE_PREFIXES,
  FRESH_VERSION_ONE,
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  LEGACY_VERSION_ONE,
  MANAGER_CHAT_ID,
  ORDINARY_XTR_LIMITS,
  PRICE_NOW,
  SESSION_COOKIE,
  SPEC_09_DEGREES,
  VALID_ENV,
  authRefusal,
  cookieValue,
  createClock,
  extractEditorValues,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  makeExpandedVersion,
  makeLegacyVersion,
  makeMigratedExpandedVersion,
  parseHistoryRows,
  parseInputs,
  persianDigits,
  stripTags,
  toAsciiDigits,
  uuid,
  type ExpandedPriceVersionRow,
  type LegacyPriceVersionRow,
  type PriceVersionRow,
};

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CommitFailure = "before" | "afterInsert";

export class Spec09Ticket02PricingRepository extends Spec09PricingRepository {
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

  restore(snapshot: ReturnType<Spec09Ticket02PricingRepository["snapshot"]>) {
    this.versions = new Map(
      [...snapshot.versions.entries()].map(([version, row]) => [
        version,
        structuredClone(row),
      ]),
    );
    this.currentVersion = snapshot.currentVersion;
  }

  async commitPublication(version: PriceVersionRow): Promise<void> {
    const before = this.snapshot();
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
      this.restore(before);
      throw error;
    }
  }

  async transaction<T>(work: (repository: any) => Promise<T>): Promise<T> {
    const before = this.snapshot();
    try {
      return await work(this);
    } catch (error) {
      this.restore(before);
      throw error;
    }
  }
}

export interface Spec09Ticket02WorldOptions {
  rows?: PriceVersionRow[];
  currentVersion?: number | null;
  initialNow?: Date;
  env?: Record<string, string>;
  invoiceLimits?: { minStars: number; maxStars: number };
}

export function createSpec09Ticket02World(
  options: Spec09Ticket02WorldOptions = {},
) {
  const config = parseConfig({ ...VALID_ENV, ...(options.env ?? {}) });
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
  const pricingRepository = new Spec09Ticket02PricingRepository();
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
    invoiceLimits: options.invoiceLimits ?? ORDINARY_XTR_LIMITS,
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

export async function loginSpec09Ticket02World(
  options: Spec09Ticket02WorldOptions = {},
) {
  const world = createSpec09Ticket02World(options);
  const login = await loginViaHttp(world as any);
  return {
    world,
    login,
    cookie: `${SESSION_COOKIE}=${login.rawSessionToken}`,
  };
}

export type Ticket02Form = ReturnType<typeof extractEditorValues>;

export interface Ticket02FormOverrides {
  amounts?: Partial<Record<(typeof AMOUNT_FIELDS)[number], string>>;
  enabled?: Partial<Record<(typeof DEGREE_PREFIXES)[number], string>>;
}

export function validTicket02Entries(
  form: Ticket02Form,
  overrides: Ticket02FormOverrides = {},
): Array<[string, string]> {
  const entries: Array<[string, string]> = [
    ["form_id", form.formId],
    ["csrf_token", form.csrfToken],
  ];
  for (const { prefix } of SPEC_09_DEGREES) {
    const baseField = `${prefix}_base` as (typeof AMOUNT_FIELDS)[number];
    entries.push([
      baseField,
      overrides.amounts?.[baseField] ?? form.amounts[baseField],
    ]);
    entries.push([
      `${prefix}_enabled`,
      overrides.enabled?.[prefix] ?? form.enabled[prefix].value ?? "0",
    ]);
  }
  entries.push([
    "rush_surcharge",
    overrides.amounts?.rush_surcharge ?? form.amounts.rush_surcharge,
  ]);
  entries.push([
    "revision_fee",
    overrides.amounts?.revision_fee ?? form.amounts.revision_fee,
  ]);
  return entries;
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

export async function getPricesForm(
  world: { app: any },
  rawSessionToken: string,
) {
  const response = await getWithSession(
    world.app,
    "/manager/prices",
    rawSessionToken,
  );
  if (response.statusCode !== 200) {
    throw new Error(`expected price editor 200, got ${response.statusCode}`);
  }
  return { page: response, form: extractEditorValues(response.body ?? "") };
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

export function expectPersianFieldError(body: string, field: string): void {
  const errors = fieldErrorTexts(body, field);
  if (errors.length === 0) {
    throw new Error(`expected a Persian field error for ${field} in: ${body}`);
  }
  for (const text of errors) {
    if (!/[\u0600-\u06FF]/.test(text)) {
      throw new Error(`expected Persian error text for ${field}, got: ${text}`);
    }
  }
}

export function expectNoPublication(
  repository: Spec09Ticket02PricingRepository,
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

export function historyRowFor(
  rows: Array<{ version: number; text: string; raw: string }>,
  version: number,
) {
  const row = rows.find((entry) => entry.version === version);
  if (!row) throw new Error(`missing history row version ${version}`);
  return row;
}
