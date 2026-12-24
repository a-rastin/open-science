import { parseConfig } from "../../src/app/config";
import { createOperations } from "../../src/app/operations/index";
import { createServer } from "../../src/app/server";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import { createOrders, createPricing } from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import { createDeliverables } from "../../src/modules/deliverables/index";
import { createRevisions } from "../../src/modules/revisions/index";
import { FakeDeliverablesRepository } from "./spec-04-ticket-01-harness";
import { FakeIdSource } from "./spec-03-ticket-01-harness";
import {
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  MANAGER_CHAT_ID,
  SESSION_COOKIE,
  VALID_ENV,
  createClock,
  loginViaHttp,
  postForm,
} from "./spec-03-ticket-02-harness";
import {
  FRESH_VERSION_ONE,
  ORDINARY_XTR_LIMITS,
  PRICE_NOW,
  SPEC_09_DEGREES,
  makeExpandedVersion,
  persianDigits,
  uuid,
  type PriceVersionRow,
} from "./spec-09-ticket-01-harness";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  OTHER_CUSTOMER_CHAT,
  OTHER_CUSTOMER_PHONE,
  OTHER_CUSTOMER_USER,
  PRICING_UNAVAILABLE_TEXT,
  SHOP_PAUSED_NOTICE,
  UNIVERSITY_PROMPT,
  DECLARATION_ACCEPT_TEXT,
  Spec09Ticket04PricingRepository,
  Spec09Ticket04OrdersRepository,
  Spec09Ticket04ConversationStore,
  Spec09Ticket04Customers,
  makeDraft,
  makeQuotedDraft,
  publishPricesViaDashboard as publishTicket04Prices,
  suspendAllDegrees as suspendTicket04AllDegrees,
  enableAllDegrees as enableTicket04AllDegrees,
  bindCustomer as bindTicket04Customer,
  bindOtherCustomer as bindTicket04OtherCustomer,
  sendText as sendTicket04Text,
  sendCallback as sendTicket04Callback,
  messagesSince,
  combinedText,
  collectButtons,
  findButtonData,
  openShop as openTicket04Shop,
  acceptDeclaration as acceptTicket04Declaration,
  resumeDraftFromShop as resumeTicket04Draft,
  armOrderLock as armTicket04OrderLock,
} from "./spec-09-ticket-04-harness";
import {
  DEGREE_PROMPT,
  MAJOR_PROMPT,
  TITLE_PROMPT,
  STUDENT_NAME_PROMPT,
  degreeButtons,
  degreeButtonLabels,
  majorButtons,
  findButtonDataContaining,
  advanceToDegreePrompt as advanceTicket05DegreePrompt,
  reachMajorPrompt as reachTicket05MajorPrompt,
} from "./spec-09-ticket-05-harness";
import {
  FakePaymentsRepository,
  RecordingGateway,
  FakeInvoiceScheduler,
} from "./spec-08-ticket-04-harness";
import { FakeRevisionsRepository } from "./spec-08-ticket-01-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  OTHER_CUSTOMER_CHAT,
  OTHER_CUSTOMER_PHONE,
  OTHER_CUSTOMER_USER,
  PRICING_UNAVAILABLE_TEXT,
  SHOP_PAUSED_NOTICE,
  UNIVERSITY_PROMPT,
  DECLARATION_ACCEPT_TEXT,
  DEGREE_PROMPT,
  MAJOR_PROMPT,
  TITLE_PROMPT,
  STUDENT_NAME_PROMPT,
  FRESH_VERSION_ONE,
  MANAGER_CHAT_ID,
  SESSION_COOKIE,
  makeExpandedVersion,
  persianDigits,
  uuid,
  degreeButtons,
  degreeButtonLabels,
  majorButtons,
  findButtonDataContaining,
  makeDraft,
  makeQuotedDraft,
  messagesSince,
  combinedText,
  collectButtons,
  findButtonData,
};

export const NOW = PRICE_NOW;
export const RUSH_PROMPT_TEXT = "زمان تحویل سفارش";
export const PRICES_CHANGED_TEXT =
  "قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.";

function callbackDataOf(button: any): string {
  return button.callback_data ?? button.callbackData ?? button.data;
}

export class Ticket06RevisionsRepository extends FakeRevisionsRepository {
  snapshot() {
    return {
      rows: new Map(
        [...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]),
      ),
      entitlements: new Map(
        [...this.entitlements.entries()].map(([id, row]) => [
          id,
          structuredClone(row),
        ]),
      ),
    };
  }

  restore(snapshot: any) {
    this.rows = snapshot.rows;
    this.entitlements = snapshot.entitlements;
  }

  seedEntitlement(entitlement: any) {
    this.entitlements.set(entitlement.orderId, structuredClone(entitlement));
  }

  allRequests() {
    return [...this.rows.values()].map((row) => structuredClone(row));
  }
}

export interface Ticket06WorldOptions {
  rows?: PriceVersionRow[];
  currentVersion?: number | null;
  initialNow?: Date;
  concurrentTransactions?: boolean;
  env?: Record<string, string>;
}

export function createSpec09Ticket06World(options: Ticket06WorldOptions = {}) {
  const config = parseConfig({
    ...VALID_ENV,
    SESSION_TTL_SECONDS: "2678400",
    ...(options.env ?? {}),
  });
  const managerAuthRepository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? PRICE_NOW);
  const idSource = new FakeIdSource();
  const oneTimeCodeSource = new FakeOneTimeCodeSource();
  const gateway = new RecordingGateway();
  const managerAuth = createManagerAuthentication({
    repository: managerAuthRepository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const pricingRepository = new Spec09Ticket04PricingRepository();
  if (options.rows !== undefined) {
    for (const row of options.rows) pricingRepository.seedVersion(row);
    pricingRepository.setCurrent(options.currentVersion ?? null);
  } else if (options.currentVersion !== null) {
    pricingRepository.seedVersion(FRESH_VERSION_ONE);
    pricingRepository.setCurrent(
      options.currentVersion ?? FRESH_VERSION_ONE.version,
    );
  }
  const pricing = createPricing({
    repository: pricingRepository,
    clock,
    invoiceLimits: ORDINARY_XTR_LIMITS,
  } as any);
  const ordersRepository = new Spec09Ticket04OrdersRepository();
  const conversations = new Spec09Ticket04ConversationStore();
  const customers = new Spec09Ticket04Customers();
  const scheduler = new FakeInvoiceScheduler();
  const paymentsRepository = new FakePaymentsRepository();
  const payments = createPayments({
    repository: paymentsRepository as any,
    clock,
  });
  const orders = createOrders({
    repository: ordersRepository as any,
    pricing,
    clock,
    idSource,
  });
  const deliverablesRepository = new FakeDeliverablesRepository();
  const deliverables = createDeliverables({
    repository: deliverablesRepository as any,
    gateway: gateway as any,
    clock,
    idSource,
    deliveryChatId: "-100900002",
  });
  const revisionsRepository = new Ticket06RevisionsRepository();
  const revisions = createRevisions({
    repository: revisionsRepository as any,
    orders: orders as any,
    deliverables: deliverables as any,
    pricing,
    payments,
    clock,
    idSource,
  } as any);
  const scope = {
    customers,
    conversations,
    orders,
    payments,
    deliverables,
    revisions,
    scheduler,
  } as any;

  let queue: Promise<unknown> = Promise.resolve();
  const uow = {
    run<T>(work: (current: typeof scope) => Promise<T>): Promise<T> {
      if (options.concurrentTransactions) return work(scope);
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const paymentsSnapshot = paymentsRepository.snapshot();
        const pricingSnapshot = pricingRepository.snapshot();
        const deliverablesSnapshot = deliverablesRepository.snapshot();
        const revisionsSnapshot = revisionsRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          pricingRepository.restore(pricingSnapshot);
          deliverablesRepository.restore(deliverablesSnapshot);
          revisionsRepository.restore(revisionsSnapshot);
          scheduler.restore(schedulerSnapshot);
          conversations.restore(conversationsSnapshot);
          throw error;
        }
      });
      queue = next.then(
        () => undefined,
        () => undefined,
      );
      return next as Promise<T>;
    },
  };

  let updateCounter = 0;

  function buildOperations() {
    return createOperations({
      uow,
      gateway: gateway as any,
      clock,
      idSource,
      managerChatId: MANAGER_CHAT_ID,
    });
  }

  function buildApp(operations: any) {
    return createServer({
      config,
      managerAuth,
      gateway: gateway as any,
      clock,
      pricing,
      orders,
      payments,
      deliverables,
      revisions,
      operations,
    } as any);
  }

  const world: any = {
    app: null as any,
    config,
    repository: managerAuthRepository,
    managerAuthRepository,
    managerAuth,
    clock,
    idSource,
    oneTimeCodeSource,
    appGateway: gateway,
    gateway,
    pricingRepository,
    pricing,
    ordersRepository,
    orders,
    conversations,
    customers,
    scheduler,
    paymentsRepository,
    payments,
    deliverables,
    deliverablesRepository,
    revisions,
    revisionsRepository,
    uow,
    operations: null as any,
    nextUpdateId() {
      updateCounter += 1;
      return updateCounter;
    },
    restartOperations() {
      world.operations = buildOperations();
      world.app = buildApp(world.operations);
      return world.operations;
    },
  };
  world.operations = buildOperations();
  world.app = buildApp(world.operations);
  return world;
}

export type Ticket06World = ReturnType<typeof createSpec09Ticket06World>;

export async function loginSpec09Ticket06World(
  options: Ticket06WorldOptions = {},
) {
  const world = createSpec09Ticket06World(options);
  const login = await loginViaHttp(world as any);
  return {
    world,
    login,
    cookie: `${SESSION_COOKIE}=${login.rawSessionToken}`,
  };
}

export function restartOperations(world: Ticket06World) {
  return world.restartOperations();
}

export function bindCustomer(
  world: Ticket06World,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
  phone = CUSTOMER_PHONE,
) {
  return bindTicket04Customer(world as any, chatId, userId, phone);
}

export function bindOtherCustomer(world: Ticket06World) {
  return bindTicket04OtherCustomer(world as any);
}

export async function publishPricesViaDashboard(
  world: Ticket06World,
  rawSessionToken: string,
  cookie: string,
  overrides: Parameters<typeof publishTicket04Prices>[3] = {},
) {
  return publishTicket04Prices(
    world as any,
    rawSessionToken,
    cookie,
    overrides,
  );
}

export function allDisabledSwitches() {
  return Object.fromEntries(
    SPEC_09_DEGREES.map(({ prefix }) => [prefix, "0"]),
  );
}

export function allEnabledSwitches() {
  return Object.fromEntries(
    SPEC_09_DEGREES.map(({ prefix }) => [prefix, "1"]),
  );
}

export function suspendAllDegrees(
  world: Ticket06World,
  rawSessionToken: string,
  cookie: string,
) {
  return suspendTicket04AllDegrees(world as any, rawSessionToken, cookie);
}

export function enableAllDegrees(
  world: Ticket06World,
  rawSessionToken: string,
  cookie: string,
) {
  return enableTicket04AllDegrees(world as any, rawSessionToken, cookie);
}

export function armOrderLock(
  world: Ticket06World,
  hook: () => Promise<void>,
) {
  return armTicket04OrderLock(world as any, hook);
}

export function sendText(
  world: Ticket06World,
  text: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  return sendTicket04Text(world as any, text, chatId, userId);
}

export function sendCallback(
  world: Ticket06World,
  data: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  return sendTicket04Callback(world as any, data, chatId, userId);
}

export async function sendTextSafely(
  world: Ticket06World,
  text: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  const mark = world.gateway.messages.length;
  let thrown: unknown = null;
  try {
    await sendText(world, text, chatId, userId);
  } catch (error) {
    thrown = error;
  }
  const messages = messagesSince(world as any, mark);
  return { thrown, messages, text: combinedText(messages) };
}

export async function sendCallbackSafely(
  world: Ticket06World,
  data: string,
  chatId = CUSTOMER_CHAT,
  userId = CUSTOMER_USER,
) {
  const mark = world.gateway.messages.length;
  let thrown: unknown = null;
  try {
    await sendCallback(world, data, chatId, userId);
  } catch (error) {
    thrown = error;
  }
  const messages = messagesSince(world as any, mark);
  return { thrown, messages, text: combinedText(messages) };
}

export function sendPreCheckout(
  world: Ticket06World,
  input: {
    preCheckoutQueryId?: string;
    invoicePayload: string;
    totalAmount: number;
    currency?: string;
    chatId?: string;
    userId?: string;
  },
) {
  return world.operations.handleUpdate({
    updateId: world.nextUpdateId(),
    kind: "pre_checkout_query",
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    preCheckoutQueryId: input.preCheckoutQueryId ?? "pre-checkout-1",
  } as any);
}

export function sendSuccessfulPayment(
  world: Ticket06World,
  input: {
    invoicePayload: string;
    totalAmount: number;
    chargeId: string;
    providerChargeId?: string;
    currency?: string;
    chatId?: string;
    userId?: string;
  },
) {
  return world.operations.handleUpdate({
    updateId: world.nextUpdateId(),
    kind: "successful_payment",
    chatId: input.chatId ?? CUSTOMER_CHAT,
    userId: input.userId ?? CUSTOMER_USER,
    currency: input.currency ?? "XTR",
    totalAmount: input.totalAmount,
    invoicePayload: input.invoicePayload,
    telegramPaymentChargeId: input.chargeId,
    providerPaymentChargeId: input.providerChargeId ?? "provider-" + input.chargeId,
  } as any);
}

export async function runDueJobs(
  world: Ticket06World,
  now: Date = world.clock.now(),
) {
  return world.scheduler.runDue(now, async (job: any) => {
    await world.operations.handleJob(job);
  });
}

export function openShop(
  world: Ticket06World,
  options: { chatId?: string; userId?: string } = {},
) {
  return openTicket04Shop(world as any, options);
}

export function acceptDeclaration(
  world: Ticket06World,
  options: { chatId?: string; userId?: string } = {},
) {
  return acceptTicket04Declaration(world as any, options);
}

export async function resumeDraftFromShop(
  world: Ticket06World,
  options: { chatId?: string; userId?: string } = {},
) {
  return resumeTicket04Draft(world as any, options);
}

export async function advanceToDegreePrompt(
  world: Ticket06World,
  options: {
    chatId?: string;
    userId?: string;
    university?: string;
  } = {},
) {
  return advanceTicket05DegreePrompt(world as any, options);
}

export async function reachMajorPrompt(
  world: Ticket06World,
  options: {
    chatId?: string;
    userId?: string;
    university?: string;
    degreeLabel?: string;
  } = {},
) {
  return reachTicket05MajorPrompt(world as any, options);
}

export function makeDeliveredOrder(overrides: Record<string, any> = {}) {
  return makeDraft({
    id: uuid(6701),
    customerPhone: CUSTOMER_PHONE,
    state: "delivered",
    university: "دانشگاه علوم پزشکی تهران",
    degree: "phd",
    major: "مهندسی زیست‌پزشکی",
    title: "عنوان تحویل‌شده",
    rush: false,
    quoteVersion: 1,
    totalStars: 800,
    depositStars: 400,
    finalPaymentStars: 400,
    acceptedAt: new Date("2026-06-02T09:00:00.000Z"),
    deadlineAt: new Date("2026-06-16T09:00:00.000Z"),
    readyAt: new Date("2026-06-14T09:00:00.000Z"),
    ...overrides,
  });
}

export async function seedDeliveredVersion(
  world: Ticket06World,
  orderId: string,
  deliveredAt: Date = NOW,
  version = 1,
) {
  const row = {
    id: "deliverable-" + orderId + "-v" + version,
    orderId,
    version,
    revisionRequestId: null,
    fileName: "proposal.zip",
    telegramChatId: "-100900002",
    telegramMessageId: 100 + version,
    telegramFileId: "tg-file-" + orderId + "-v" + version,
    telegramFileUniqueId: "tg-unique-" + orderId + "-v" + version,
    fileSizeBytes: 2048,
    uploadedAt: deliveredAt,
    deliveredAt,
  };
  await world.deliverablesRepository.insert(row);
  return row;
}

export async function openOrderDetail(
  world: Ticket06World,
  orderId: string,
  options: { chatId?: string; userId?: string } = {},
) {
  const chatId = options.chatId ?? CUSTOMER_CHAT;
  const userId = options.userId ?? CUSTOMER_USER;
  const mark = world.gateway.messages.length;
  await sendText(world, "سفارش‌های من", chatId, userId);
  const listMessages = messagesSince(world as any, mark);
  const viewData = findButtonDataContaining(listMessages, orderId);
  const detailMark = world.gateway.messages.length;
  await sendCallback(world, viewData, chatId, userId);
  return messagesSince(world as any, detailMark);
}

export function rushButtons(messages: any[]) {
  return collectButtons(messages).filter((button) =>
    String(callbackDataOf(button) ?? "").startsWith("rush:"),
  );
}

export function latestRushOffer(messages: any[]) {
  const buttons = rushButtons(messages);
  const parse = (choice: "no" | "yes") => {
    const button = buttons.find((candidate) =>
      String(callbackDataOf(candidate) ?? "").endsWith(":" + choice),
    );
    if (!button) {
      throw new Error(
        "no Rush offer " +
          choice +
          " button found; messages=" +
          JSON.stringify(messages),
      );
    }
    const data = callbackDataOf(button);
    const parts = String(data).split(":");
    if (parts.length !== 3 || parts[0] !== "rush") {
      throw new Error("unexpected Rush callback data: " + data);
    }
    return { data, offerId: parts[1] };
  };
  return {
    no: parse("no"),
    yes: parse("yes"),
    offerId: parse("no").offerId,
  };
}

export function degreeChoiceButtons(messages: any[]) {
  const labels = new Set(SPEC_09_DEGREES.map((entry) => entry.label));
  return collectButtons(messages).filter((button) =>
    labels.has(String(button.text ?? "")),
  );
}

export function degreeChoiceLabels(messages: any[]) {
  return degreeChoiceButtons(messages).map((button) => button.text);
}

export function findDegreeChoiceData(messages: any[], label: string) {
  const button = degreeChoiceButtons(messages).find(
    (candidate) => candidate.text === label,
  );
  if (!button) {
    throw new Error(
      'degree choice "' +
        label +
        '" not found; labels=' +
        JSON.stringify(degreeChoiceLabels(messages)),
    );
  }
  return callbackDataOf(button);
}

const DEGREE_CHOICE_DATA =
  /^degree:(clinical_subspecialty_doctorate|clinical_specialty_doctorate|professional_doctorate|phd|masters)$/;

export function switchActionButton(messages: any[]) {
  return collectButtons(messages).find((button) => {
    const text = String(button.text ?? "");
    const data = String(callbackDataOf(button) ?? "");
    if (
      DEGREE_CHOICE_DATA.test(data) ||
      data.startsWith("rush:") ||
      data.startsWith("major:")
    ) {
      return false;
    }
    return (
      /مقطع/.test(text) ||
      /^order:(degree|switch|change|edit_degree)/.test(data) ||
      /^degree:(switch|change|edit)/.test(data) ||
      /switch.*degree|degree.*switch/i.test(data)
    );
  });
}

export function resumeOrderAction(
  world: Ticket06World,
  orderId: string,
  options: { chatId?: string; userId?: string } = {},
) {
  return sendCallbackSafely(
    world,
    "order:resume:" + orderId,
    options.chatId,
    options.userId,
  );
}

export async function openDegreeSwitchPrompt(
  world: Ticket06World,
  orderId: string,
  options: { chatId?: string; userId?: string } = {},
) {
  const chatId = options.chatId ?? CUSTOMER_CHAT;
  const userId = options.userId ?? CUSTOMER_USER;
  const detail = await openOrderDetail(world, orderId, { chatId, userId });
  const button = switchActionButton(detail);
  if (!button) {
    throw new Error(
      "no Degree switch action in Draft details; labels=" +
        JSON.stringify(collectButtons(detail).map((candidate) => candidate.text)),
    );
  }
  const mark = world.gateway.messages.length;
  await sendCallback(world, callbackDataOf(button), chatId, userId);
  return messagesSince(world as any, mark);
}

export async function openRevisionIntake(world: Ticket06World, orderId: string) {
  const detail = await openOrderDetail(world, orderId);
  const data = findButtonData(detail, "درخواست بازنگری");
  const mark = world.gateway.messages.length;
  await sendCallback(world, data);
  return messagesSince(world as any, mark);
}

export function invoicesForOrder(
  world: Ticket06World,
  orderId: string,
  purpose?: string,
) {
  return world.paymentsRepository
    .invoicesForOrder(orderId)
    .filter((invoice: any) => !purpose || invoice.purpose === purpose);
}

export function invoiceEnsureJobsFor(
  world: Ticket06World,
  orderId: string,
  purpose = "deposit",
) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.kind === "invoice.ensure" &&
      job.dedupeKey ===
        "invoice:" + purpose + ":" + orderId + ":ensure",
  );
}

export function revisionEnsureJobsFor(
  world: Ticket06World,
  revisionRequestId: string,
) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.kind === "invoice.ensure" &&
      job.dedupeKey ===
        "invoice:revision_fee:" + revisionRequestId + ":ensure",
  );
}

export function postConfirmRevision(
  world: Ticket06World,
  login: { rawSessionToken: string; csrfToken: string },
  revisionId: string,
) {
  return postForm(
    world.app,
    "/manager/revisions/" + encodeURIComponent(revisionId) + "/confirm",
    { csrf_token: login.csrfToken },
    { cookie: SESSION_COOKIE + "=" + login.rawSessionToken },
  );
}
