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
  createClock,
  getWithSession,
  header,
  loginViaHttp,
} from "./spec-03-ticket-02-harness";
import { FakeIdSource } from "./spec-03-ticket-01-harness";
import {
  FRESH_VERSION_ONE,
  ORDINARY_XTR_LIMITS,
  PRICE_NOW,
  SPEC_09_DEGREES,
  FakeSpec09Gateway,
  extractEditorValues,
  makeExpandedVersion,
  parseHistoryRows,
  persianDigits,
  stripTags,
  toAsciiDigits,
  uuid,
  type ExpandedPriceVersionRow,
  type PriceVersionRow,
} from "./spec-09-ticket-01-harness";
import {
  AMOUNT_FIELDS,
  DEGREE_PREFIXES,
  Spec09Ticket02PricingRepository,
  followRedirect,
  getPricesForm,
  historyRowFor,
  parseInputs,
  postPricesRaw,
  validTicket02Entries,
  type Ticket02Form,
} from "./spec-09-ticket-02-harness";

export {
  AMOUNT_FIELDS,
  DEFAULT_IP,
  DEGREE_PREFIXES,
  FRESH_VERSION_ONE,
  MANAGER_CHAT_ID,
  ORDINARY_XTR_LIMITS,
  PRICE_NOW,
  SESSION_COOKIE,
  SPEC_09_DEGREES,
  authRefusal,
  extractEditorValues,
  followRedirect,
  getPricesForm,
  getWithSession,
  header,
  historyRowFor,
  makeExpandedVersion,
  parseHistoryRows,
  persianDigits,
  postPricesRaw,
  stripTags,
  toAsciiDigits,
  uuid,
  validTicket02Entries,
  type Ticket02Form,
};

export class Spec09Ticket03PricingRepository extends Spec09Ticket02PricingRepository {
  replayHoldCount = 0;
  replayHoldTimeoutMs = 40;
  private replayEntered = 0;
  private replayWaiters: Array<() => void> = [];

  async findByFormId(formId: string): Promise<PriceVersionRow | null> {
    if (this.replayHoldCount > 1) {
      this.replayEntered += 1;
      if (this.replayEntered >= this.replayHoldCount) {
        this.replayEntered = 0;
        const waiters = this.replayWaiters;
        this.replayWaiters = [];
        for (const release of waiters) release();
      } else {
        await new Promise<void>((resolve) => {
          this.replayWaiters.push(resolve);
          setTimeout(() => {
            this.replayEntered = Math.max(0, this.replayEntered - 1);
            resolve();
          }, this.replayHoldTimeoutMs);
        });
      }
    }
    return super.findByFormId(formId);
  }
}

export interface Ticket03WorldOptions {
  rows?: PriceVersionRow[];
  currentVersion?: number | null;
  initialNow?: Date;
  env?: Record<string, string>;
  invoiceLimits?: { minStars: number; maxStars: number };
  pricingRepository?: Spec09Ticket03PricingRepository;
}

export function createSpec09Ticket03World(
  options: Ticket03WorldOptions = {},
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
  const pricingRepository =
    options.pricingRepository ?? new Spec09Ticket03PricingRepository();
  if (options.rows !== undefined) {
    for (const row of options.rows) pricingRepository.seedVersion(row);
    pricingRepository.setCurrent(options.currentVersion ?? null);
  } else if (!options.pricingRepository) {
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

export async function loginSpec09Ticket03World(
  options: Ticket03WorldOptions = {},
) {
  const world = createSpec09Ticket03World(options);
  const login = await loginViaHttp(world as any);
  return {
    world,
    login,
    cookie: `${SESSION_COOKIE}=${login.rawSessionToken}`,
  };
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function mixedDigits(value: string | number): string {
  let index = 0;
  return String(value).replace(/\d/g, (digit) => {
    const style = index % 3;
    index += 1;
    if (style === 0) return digit;
    if (style === 1) return PERSIAN_DIGITS[Number(digit)];
    return ARABIC_INDIC_DIGITS[Number(digit)];
  });
}

export function loseNextPricesResponseAfterCommit(world: { app: any }) {
  const originalInject = world.app.inject.bind(world.app);
  let armed = true;
  world.app.inject = async (request: any) => {
    const response = await originalInject(request);
    if (
      armed &&
      request &&
      request.method === "POST" &&
      request.url === "/manager/prices"
    ) {
      armed = false;
      world.app.inject = originalInject;
      throw new Error("simulated lost dashboard response after commit");
    }
    return response;
  };
}

export function parseHistoryCursors(body: string) {
  const cursors: Array<{ href: string; url: string; before: number }> = [];
  const seen = new Set<string>();
  for (const match of body.matchAll(/<a\b[^>]*>/gi)) {
    const tag = match[0];
    const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    if (!hrefMatch) continue;
    const href = (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? "")
      .replace(/&amp;/g, "&");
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
