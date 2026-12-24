import {
  DEGREE_LABELS,
  DomainError,
  MAJOR_LABELS,
  MAJORS_BY_DEGREE,
  ORDER_STATE_LABELS,
  type Degree,
  type LegacyDegree,
  type Major,
  type Order,
  type Orders,
  type PriceOptions,
} from "../../modules/ordering/index";
import {
  INVOICE_CURRENCY,
  ensureInvoice,
  invoicePayload,
  type Invoice,
  type Payments,
} from "../../modules/payments/index";
import type {
  DeliverableVersion,
  Deliverables,
  TelegramFileRef,
} from "../../modules/deliverables/index";
import type {
  RevisionContentInput,
  RevisionDocument,
  RevisionRequest,
  Revisions,
} from "../../modules/revisions/index";
import {
  FINAL_PAYMENT_LABEL,
  REVISION_FEE_PAYMENT_LABEL,
  finalPaymentMessage,
  readyNotice,
  revisionFeePaymentMessage,
  toPersianDigits,
  type OutgoingMessage,
  type ReplyMarkup,
  type TelegramButton,
} from "../../modules/notifications/index";
import type { Logger } from "../logger";

export type { ReplyMarkup, TelegramButton } from "../../modules/notifications/index";

export interface TelegramUpdate {
  updateId: number;
  kind: "message" | "callback_query" | "pre_checkout_query" | "successful_payment";
  chatId: string;
  userId: string;
  text?: string;
  data?: string;
  preCheckoutQueryId?: string;
  currency?: string;
  totalAmount?: number;
  invoicePayload?: string;
  telegramPaymentChargeId?: string;
  providerPaymentChargeId?: string;
  document?: RevisionDocument;
  contact?: {
    phoneNumber: string;
    userId: string;
  };
  callbackQueryId?: string;
}

export interface OperationsGateway {
  sendMessage(input: {
    chatId: string;
    text: string;
    replyMarkup?: ReplyMarkup;
  }): Promise<{ messageId: number }>;
  sendDocument(input: {
    chatId: string;
    fileId: string;
    fileName?: string;
    caption?: string;
  }): Promise<unknown>;
  createInvoiceLink(input: {
    currency: string;
    prices: Array<{ label: string; amount: number }>;
    payload: string;
  }): Promise<string>;
  answerPreCheckoutQuery(input: {
    preCheckoutQueryId: string;
    ok: boolean;
    errorMessage?: string;
  }): Promise<void>;
}

export interface Conversation {
  step: string | null;
  draftOrderId: string | null;
  offerId: string | null;
  offerVersion: number | null;
  offerDegree?: Degree | null;
}

export interface OperationsScope {
  customers: {
    requireByChat(chatId: string): Promise<{ phone: string }>;
    resolveByTelegramUser(telegramUserId: string): Promise<{ phone: string } | null>;
    findChatByPhone?(phone: string): Promise<string | null>;
  };
  conversations: {
    get(chatId: string): Promise<Conversation | null>;
    lock?(chatId: string): Promise<Conversation | null>;
    save(conversation: {
      chatId: string;
      step: string | null;
      draftOrderId: string | null;
      offerId?: string | null;
      offerVersion?: number | null;
      offerDegree?: Degree | null;
    }): Promise<void>;
    clear?(chatId: string): Promise<void>;
    clearByDraftOrderId?(orderId: string): Promise<void>;
  };
  orders: Orders;
  payments: Payments;
  deliverables: Deliverables;
  revisions?: Revisions;
  scheduler: {
    schedule(job: {
      kind: string;
      dedupeKey: string;
      runAt: Date;
      payload: unknown;
      maxAttempts?: number;
      backoffMs?: number;
    }): Promise<void>;
  };
}

export interface UnitOfWork {
  run<T>(work: (scope: OperationsScope) => Promise<T>): Promise<T>;
}

export interface OperationsDependencies {
  uow: UnitOfWork;
  gateway: OperationsGateway;
  clock: { now(): Date };
  idSource: { next(): string };
  managerChatId?: string;
  supportUsername?: string;
  supportEmail?: string;
  channelUrl?: string;
  logger?: Logger;
}

const MENU_TEXT = [
  "منوی اصلی:",
  "فروشگاه",
  "سفارش‌های من",
  "پشتیبانی",
  "اطلاعات کاربری",
].join("\n");

const SUPPORT_TEXT = "برای ارتباط با پشتیبانی پیام بدهید.";
const ACCOUNT_INFO_TEXT = "اطلاعات کاربری شما در دسترس است.";
const ORDER_NOT_ACCESSIBLE_MESSAGE = "این سفارش یافت نشد یا به حساب شما تعلق ندارد.";
const STALE_CALLBACK_MESSAGE = "این عملیات در وضعیت فعلی سفارش مجاز نیست.";
const DRAFT_CANCELLED_MESSAGE = "پیش‌نویس سفارش شما لغو شد.";
const NO_ORDERS_MESSAGE = "هنوز سفارشی ندارید.";

const SHOP_TEXT = [
  "فروشگاه",
  "",
  "سرویس موجود: نگارش پروپوزال",
  "",
  "پیش از شروع، لطفاً متن تعهدنامه را بخوانید. با زدن دکمهٔ «متن را خوانده و مفاد آن را می‌پذیرم» تأیید می‌کنید که متن را خوانده‌اید.",
].join("\n");

const UNIVERSITY_PROMPT = "نام دانشگاه محل تحصیل خود را بنویسید.";
const UNIVERSITY_PROMPT_FIVE_DEGREES = "نام دانشگاه محل تحصیل خود را وارد کنید";
const DEGREE_PROMPT = "لطفا مقطع تحصیلی خود را انتخاب کنید.";
const DEGREE_PROMPT_FIVE_DEGREES = "مقطع تحصیلی خود را انتخاب کنید";
const SHOP_PAUSED_NOTICE = "ثبت سفارش جدید موقتاً متوقف است.";
const MAJOR_PROMPT = "رشتهٔ تحصیلی خود را انتخاب کنید.";
export const MAJOR_PROMPT_FIVE_DEGREES = "نام رشته تحصیلی خود را وارد کنید";
const TITLE_PROMPT = "عنوان پروپوزال خود را بنویسید.";
const TITLE_PROMPT_FIVE_DEGREES = "عنوان پروپوزال خود را وارد کنید";
const DEGREE_DISABLED_MESSAGE =
  "این مقطع تحصیلی غیرفعال است. لطفاً یکی از مقاطع فعال را انتخاب کنید.";
const DEGREE_PAUSED_MESSAGE =
  "در حال حاضر هیچ مقطع تحصیلی فعال نیست و ثبت انتخاب موقتاً متوقف است.";
const EDIT_TITLE_PROMPT = "عنوان جدید پروپوزال خود را بنویسید.";
const TITLE_UPDATED_MESSAGE = "عنوان سفارش شما به‌روزرسانی شد.";
const RUSH_PROMPT = "زمان تحویل سفارش را انتخاب کنید.";
const PRICES_CHANGED_MESSAGE =
  "قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.";
const PRICING_UNAVAILABLE_MESSAGE = "قیمت‌ها در دسترس نیستند.";

const INVALID_INPUT_MESSAGE = "مقدار واردشده معتبر نیست. لطفاً دوباره تلاش کنید.";
const ACTIVE_ORDER_EXISTS_MESSAGE = "سفارش فعال دیگری برای این مشتری وجود دارد.";
const NO_DRAFT_MESSAGE = "پیش‌نویس فعالی برای شما یافت نشد. لطفاً از فروشگاه سفارش تازه بسازید.";
const ORDER_INCOMPLETE_MESSAGE = "سفارش شما هنوز کامل نشده است و قابل پرداخت نیست.";
const INVOICE_NOT_FOUND_MESSAGE = "صورت‌حساب این پرداخت یافت نشد. لطفاً دوباره درخواست پرداخت را بفرستید.";
const INVOICE_OWNER_MESSAGE = "این صورت‌حساب به حساب شما تعلق ندارد.";
const CURRENCY_MESSAGE = "واحد پرداخت این صورت‌حساب ستاره است.";
const AMOUNT_MESSAGE = "مبلغ پرداخت با صورت‌حساب مطابقت ندارد.";
const NOT_PAYABLE_MESSAGE = "این سفارش در وضعیت قابل پرداخت نیست.";
const ALREADY_PAID_MESSAGE = "پیش‌پرداخت این سفارش قبلاً پرداخت شده است.";
const FINAL_PAYMENT_ALREADY_PAID_MESSAGE = "تسویه این سفارش قبلاً پرداخت شده است.";
const FILE_RETRIEVAL_LABEL = "دریافت فایل‌ها";
const PAYMENT_REQUIRED_MESSAGE =
  "برای دریافت فایل‌ها ابتدا مبلغ تسویه نهایی سفارش را پرداخت کنید.";
const NO_RELEASED_DELIVERABLE_MESSAGE =
  "هنوز نسخهٔ تحویل‌شده‌ای برای این سفارش وجود ندارد.";
const REVISION_INTAKE_PROMPT =
  "لطفاً متن درخواست بازنگری خود را بنویسید یا یک فایل docx بفرستید. می‌توانید متن و فایل docx را با هم بفرستید.";
const REVISION_WITHDRAWN_MESSAGE = "درخواست بازنگری شما پس گرفته شد.";
const REVISION_FEE_LABEL = "هزینهٔ بازنگری";
const REVISION_FEE_ALREADY_PAID_MESSAGE =
  "هزینهٔ بازنگری این درخواست قبلاً پرداخت و ثبت شده است.";
const REVISION_FEE_NOT_REQUIRED_MESSAGE =
  "این درخواست بازنگری رایگان است و نیازی به پرداخت هزینه ندارد.";
const REVISION_FEE_STALE_MESSAGE =
  "امکان پرداخت هزینهٔ بازنگری برای این درخواست در وضعیت فعلی وجود ندارد.";
const REVISION_FEE_RECORDED_MESSAGE =
  "هزینهٔ بازنگری شما ثبت شد و درخواست در انتظار تأیید مدیر است.";
const REVISION_REQUEST_NOT_FOUND_MESSAGE = "درخواست بازنگری یافت نشد.";
const REVISION_NOT_CONFIRMABLE_MESSAGE =
  "این درخواست بازنگری در وضعیت فعلی قابل تأیید نیست.";
const REVISION_FEE_UNPAID_MESSAGE =
  "هزینهٔ بازنگری هنوز پرداخت نشده است.";
const DEPOSIT_INVOICE_LABEL = "پیش‌پرداخت نگارش پروپوزال";
const DEPOSIT_PAYMENT_MESSAGE_TEXT =
  "پیش‌پرداخت سفارش شما آمادهٔ پرداخت است.";
const DEPOSIT_PAYMENT_BUTTON_LABEL = "پرداخت پیش‌پرداخت";

interface InvoiceEnsurePayload {
  orderId: string;
  purpose: "deposit" | "final_payment" | "revision_fee";
  revisionRequestId?: string | null;
  invoiceId: string;
  chatId: string;
  messageKey: string;
  readyNotice?: boolean;
}
const REVISION_FULFIL_NOT_EDITABLE_MESSAGE =
  "برای بارگذاری بستهٔ تحویل بازنگری، درخواست بازنگری تأییدشده لازم است.";
const REVISION_EDIT_LABEL = "ویرایش درخواست بازنگری";
const REVISION_WITHDRAW_LABEL = "پس گرفتن درخواست";
const REVISION_REQUEST_LABEL = "درخواست بازنگری";
const REVISION_INTAKE_ERROR_CODES = new Set([
  "DOCX_INVALID",
  "INVALID_INPUT",
  "INVALID_STATE_TRANSITION",
  "REVISION_ACTIVE_EXISTS",
  "REVISION_NOT_EDITABLE",
]);

function isDomainError(error: unknown, code: string): boolean {
  return error instanceof Error && (error as { code?: string }).code === code;
}

function mainMenuKeyboard(): ReplyMarkup {
  return {
    inline_keyboard: [
      [{ text: "فروشگاه", callback_data: "menu:shop" }],
      [{ text: "سفارش‌های من", callback_data: "menu:orders" }],
      [{ text: "پشتیبانی", callback_data: "menu:support" }],
      [{ text: "اطلاعات کاربری", callback_data: "menu:info" }],
    ],
  };
}

function declarationKeyboard(): ReplyMarkup {
  return {
    inline_keyboard: [[{ text: "متن را خوانده و مفاد آن را می‌پذیرم", callback_data: "decl:accept" }]],
  };
}

function degreeKeyboard(degrees: readonly Degree[]): ReplyMarkup {
  return {
    inline_keyboard: degrees.map((degree) => [
      { text: DEGREE_LABELS[degree], callback_data: `degree:${degree}` },
    ]),
  };
}

function majorKeyboard(degree: LegacyDegree): ReplyMarkup {
  return {
    inline_keyboard: MAJORS_BY_DEGREE[degree].map((major: Major) => [
      { text: MAJOR_LABELS[major], callback_data: `major:${major}` },
    ]),
  };
}

function displayMajor(major: string): string {
  return Object.hasOwn(MAJOR_LABELS, major) ? MAJOR_LABELS[major] : major;
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function rushKeyboard(offerId: string): ReplyMarkup {
  return {
    inline_keyboard: [
      [
        { text: "عادی", callback_data: `rush:${offerId}:no` },
        { text: "عجله دارم", callback_data: `rush:${offerId}:yes` },
      ],
    ],
  };
}

export function rushOptionsText(options: PriceOptions): string {
  return [
    RUSH_PROMPT,
    `عادی: ${toPersianDigits(options.standard)} ستاره`,
    `عجله دارم: ${toPersianDigits(options.rushTotal)} ستاره`,
  ].join("\n");
}

function quoteText(order: Order): string {
  return [
    "پیش‌فاکتور سفارش شما:",
    `مبلغ کل: ${toPersianDigits(order.totalStars ?? 0)} ستاره`,
    `پیش‌پرداخت: ${toPersianDigits(order.depositStars ?? 0)} ستاره`,
    `تسویه نهایی: ${toPersianDigits(order.finalPaymentStars ?? 0)} ستاره`,
  ].join("\n");
}

function orderDetailText(order: Order): string {
  const lines = [
    "جزئیات سفارش:",
    `وضعیت: ${ORDER_STATE_LABELS[order.state]}`,
  ];
  if (order.title !== null) lines.push(`عنوان: ${escapeText(order.title)}`);
  if (order.university !== null) lines.push(`دانشگاه: ${escapeText(order.university)}`);
  if (order.degree !== null) lines.push(`مقطع تحصیلی: ${DEGREE_LABELS[order.degree]}`);
  if (order.major !== null) lines.push(`رشتهٔ تحصیلی: ${escapeText(displayMajor(order.major))}`);
  if (typeof order.rush === "boolean") {
    lines.push(`زمان تحویل: ${order.rush ? "عجله دارم" : "عادی"}`);
  }
  if (order.totalStars !== null && order.depositStars !== null && order.finalPaymentStars !== null) {
    lines.push(`مبلغ کل: ${toPersianDigits(order.totalStars)} ستاره`);
    lines.push(`پیش‌پرداخت: ${toPersianDigits(order.depositStars)} ستاره`);
    lines.push(`تسویه نهایی: ${toPersianDigits(order.finalPaymentStars)} ستاره`);
  }
  return lines.join("\n");
}

function revisionFeeStatusText(request: RevisionRequest): string {
  return request.feeRequired
    ? `وضعیت هزینهٔ بازنگری: نیازمند پرداخت هزینه ${toPersianDigits(request.feeStars ?? 0)} ستاره است.`
    : "وضعیت هزینهٔ بازنگری: رایگان است و هزینه ندارد.";
}

function revisionSavedReply(request: RevisionRequest, updated: boolean): string {
  const head = updated
    ? "درخواست بازنگری شما به‌روزرسانی شد."
    : "درخواست بازنگری شما ثبت شد.";
  return `${head} ${revisionFeeStatusText(request)}`;
}

function revisionFeePayKeyboard(requestId: string): ReplyMarkup {
  return {
    inline_keyboard: [
      [
        {
          text: REVISION_FEE_PAYMENT_LABEL,
          callback_data: `revision:pay:${requestId}`,
        },
      ],
    ],
  };
}

function isUnquotedDraft(order: Order): boolean {
  return (
    order.state === "draft" &&
    order.rush === null &&
    order.quoteVersion === null &&
    order.totalStars === null &&
    order.depositStars === null &&
    order.finalPaymentStars === null
  );
}

function orderActionsKeyboard(
  order: Order,
  hasReleasedDeliverable = false,
  revisionsAvailable = false,
  activeRevision: RevisionRequest | null = null,
): ReplyMarkup | undefined {
  const rows: TelegramButton[][] = [];
  if (order.state === "draft") {
    rows.push([{ text: "ادامهٔ سفارش", callback_data: `order:resume:${order.id}` }]);
    rows.push([{ text: "لغو پیش‌نویس", callback_data: `order:cancel:${order.id}` }]);
    if (isUnquotedDraft(order) && order.degree !== null) {
      rows.push([
        {
          text: "تغییر مقطع تحصیلی",
          callback_data: `order:switch:${order.id}`,
        },
      ]);
    }
  }
  if (order.state === "draft" || order.state === "awaiting_acceptance") {
    rows.push([{ text: "ویرایش عنوان", callback_data: `order:edit:${order.id}` }]);
  }
  if (order.state === "draft") {
    rows.push([{ text: "پرداخت پیش‌پرداخت", callback_data: `order:deposit:${order.id}` }]);
  }
  if (order.state === "awaiting_final_payment") {
    rows.push([
      {
        text: FINAL_PAYMENT_LABEL,
        callback_data: `order:final:${order.id}`,
      },
    ]);
  }
  if (order.state === "delivered" && hasReleasedDeliverable) {
    rows.push([
      {
        text: FILE_RETRIEVAL_LABEL,
        callback_data: `order:files:${order.id}`,
      },
    ]);
  }
  if (revisionsAvailable && order.state === "delivered") {
    if (!activeRevision) {
      rows.push([
        {
          text: REVISION_REQUEST_LABEL,
          callback_data: `order:revise:${order.id}`,
        },
      ]);
    } else if (activeRevision.status === "submitted") {
      if (activeRevision.feeRequired) {
        rows.push([
          {
            text: REVISION_FEE_PAYMENT_LABEL,
            callback_data: `revision:pay:${activeRevision.id}`,
          },
        ]);
      }
      rows.push([
        {
          text: REVISION_EDIT_LABEL,
          callback_data: `revision:edit:${activeRevision.id}`,
        },
      ]);
      rows.push([
        {
          text: REVISION_WITHDRAW_LABEL,
          callback_data: `revision:withdraw:${activeRevision.id}`,
        },
      ]);
    }
  }
  return rows.length > 0 ? { inline_keyboard: rows } : undefined;
}

function isCompleteDraft(
  order: Order | null,
): order is Order & {
  totalStars: number;
  depositStars: number;
  finalPaymentStars: number;
} {
  return (
    order !== null &&
    order.state === "draft" &&
    order.university !== null &&
    order.degree !== null &&
    order.major !== null &&
    order.title !== null &&
    typeof order.rush === "boolean" &&
    order.totalStars !== null &&
    order.depositStars !== null &&
    order.finalPaymentStars !== null
  );
}

export function createOperations({
  uow,
  gateway,
  clock,
  idSource,
  managerChatId,
  supportUsername,
  supportEmail,
  channelUrl,
  logger,
}: OperationsDependencies) {
  function supportReply(): string {
    if (!supportUsername && !supportEmail && !channelUrl) return SUPPORT_TEXT;
    const lines = ["پشتیبانی:"];
    if (supportUsername) lines.push(`تلگرام: ${supportUsername}`);
    if (supportEmail) lines.push(`ایمیل: ${supportEmail}`);
    if (channelUrl) lines.push(`کانال: ${channelUrl}`);
    return lines.join("\n");
  }

  async function accountInfoReply(chatId: string): Promise<string> {
    const customer = await uow.run((scope) => scope.customers.requireByChat(chatId));
    if (customer.phone === undefined) return ACCOUNT_INFO_TEXT;
    return `اطلاعات کاربری:\nشمارهٔ موبایل تأییدشده: ${customer.phone}`;
  }

  function send(chatId: string, text: string, replyMarkup?: ReplyMarkup) {
    return gateway.sendMessage({ chatId, text, replyMarkup });
  }

  async function expandedPricing(): Promise<boolean> {
    return uow.run((scope) => scope.orders.usesExpandedPricing());
  }

  async function universityPromptText(): Promise<string> {
    return (await expandedPricing())
      ? UNIVERSITY_PROMPT_FIVE_DEGREES
      : UNIVERSITY_PROMPT;
  }

  async function degreePromptText(): Promise<string> {
    return (await expandedPricing())
      ? DEGREE_PROMPT_FIVE_DEGREES
      : DEGREE_PROMPT;
  }

  async function titlePromptText(): Promise<string> {
    return (await expandedPricing())
      ? TITLE_PROMPT_FIVE_DEGREES
      : TITLE_PROMPT;
  }

  async function askUniversity(chatId: string, draftOrderId: string) {
    await uow.run((scope) =>
      scope.conversations.save({ chatId, step: "university", draftOrderId }),
    );
    await send(chatId, await universityPromptText());
  }

  async function askDegree(chatId: string, draftOrderId: string) {
    let degrees: Degree[];
    try {
      degrees = await uow.run((scope) => scope.orders.enabledDegrees());
    } catch (error) {
      if (isDomainError(error, "PRICING_UNAVAILABLE")) {
        await send(
          chatId,
          error instanceof DomainError
            ? error.message
            : PRICING_UNAVAILABLE_MESSAGE,
        );
        return;
      }
      throw error;
    }
    await uow.run((scope) => scope.conversations.save({ chatId, step: "degree", draftOrderId }));
    if (degrees.length === 0) {
      await send(chatId, DEGREE_PAUSED_MESSAGE);
      return;
    }
    await send(chatId, await degreePromptText(), degreeKeyboard(degrees));
  }

  async function askMajor(chatId: string, draftOrderId: string, degree: Degree) {
    await uow.run((scope) => scope.conversations.save({ chatId, step: "major", draftOrderId }));
    if (await expandedPricing()) {
      await send(chatId, MAJOR_PROMPT_FIVE_DEGREES);
      return;
    }
    await send(chatId, MAJOR_PROMPT, majorKeyboard(degree as LegacyDegree));
  }

  async function askTitle(chatId: string, draftOrderId: string) {
    await uow.run((scope) => scope.conversations.save({ chatId, step: "title", draftOrderId }));
    await send(chatId, await titlePromptText());
  }

  async function askRushOffer(chatId: string, draftOrderId: string) {
    let committed: { offerId: string; options: PriceOptions };
    try {
      committed = await uow.run(async (scope) => {
        const options = await scope.orders.offerOptions(draftOrderId);
        const order = await scope.orders.get(draftOrderId);
        const offerId = idSource.next();
        await scope.conversations.save({
          chatId,
          step: "rush",
          draftOrderId,
          offerId,
          offerVersion: options.version,
          offerDegree: order?.degree ?? null,
        });
        return { offerId, options };
      });
    } catch (error) {
      if (isDomainError(error, "PRICING_UNAVAILABLE")) {
        await send(
          chatId,
          error instanceof DomainError
            ? error.message
            : PRICING_UNAVAILABLE_MESSAGE,
        );
        return;
      }
      throw error;
    }
    await send(
      chatId,
      rushOptionsText(committed.options),
      rushKeyboard(committed.offerId),
    );
  }

  async function acceptDeclaration(chatId: string) {
    let accepted: { draft: Order; expanded: boolean };
    try {
      accepted = await uow.run(async (scope) => {
        const customer = await scope.customers.requireByChat(chatId);
        const conversation =
          typeof scope.conversations.lock === "function"
            ? await scope.conversations.lock(chatId)
            : await scope.conversations.get(chatId);
        const active = await scope.orders.findActiveForCustomer(customer.phone);
        if (active) {
          if (
            active.state === "draft" &&
            conversation?.draftOrderId === active.id
          ) {
            return {
              draft: active,
              expanded: await scope.orders.usesExpandedPricing(),
            };
          }
          throw new DomainError(
            "ORDER_ACTIVE_EXISTS",
            ACTIVE_ORDER_EXISTS_MESSAGE,
          );
        }
        const draft = await scope.orders.createDraft(customer.phone);
        const expanded = await scope.orders.usesExpandedPricing();
        await scope.conversations.save({
          chatId,
          step: "university",
          draftOrderId: draft.id,
        });
        return { draft, expanded };
      });
    } catch (error) {
      if (isDomainError(error, "ORDER_ACTIVE_EXISTS")) {
        await send(chatId, ACTIVE_ORDER_EXISTS_MESSAGE);
        return;
      }
      if (isDomainError(error, "SHOP_PAUSED")) {
        await send(chatId, SHOP_PAUSED_NOTICE);
        return;
      }
      if (isDomainError(error, "PRICING_UNAVAILABLE")) {
        await send(
          chatId,
          error instanceof DomainError
            ? error.message
            : PRICING_UNAVAILABLE_MESSAGE,
        );
        return;
      }
      throw error;
    }

    await send(
      chatId,
      accepted.expanded ? UNIVERSITY_PROMPT_FIVE_DEGREES : UNIVERSITY_PROMPT,
    );
  }

  async function submitUniversity(chatId: string, draftOrderId: string, university: string) {
    try {
      await uow.run((scope) => scope.orders.updateDraft(draftOrderId, { university }));
    } catch (error) {
      if (!isDomainError(error, "INVALID_INPUT")) throw error;
      await send(chatId, INVALID_INPUT_MESSAGE);
      await send(chatId, await universityPromptText());
      return;
    }

    await askDegree(chatId, draftOrderId);
  }

  async function submitTitle(chatId: string, draftOrderId: string, title: string) {
    try {
      await uow.run((scope) => scope.orders.updateDraft(draftOrderId, { title }));
    } catch (error) {
      if (!isDomainError(error, "INVALID_INPUT")) throw error;
      await send(chatId, INVALID_INPUT_MESSAGE);
      await send(chatId, await titlePromptText());
      return;
    }

    await askRushOffer(chatId, draftOrderId);
  }

  async function chooseDegree(chatId: string, draftOrderId: string, degree: string) {
    let result:
      | { kind: "selected"; degree: Degree; next: "major" | "title" | "rush" }
      | { kind: "disabled"; degrees: Degree[] }
      | { kind: "stale" };
    try {
      result = await uow.run(async (scope) => {
        const customer = await scope.customers.requireByChat(chatId);
        const conversation =
          typeof scope.conversations.lock === "function"
            ? await scope.conversations.lock(chatId)
            : await scope.conversations.get(chatId);
        if (
          !conversation ||
          conversation.step !== "degree" ||
          conversation.draftOrderId !== draftOrderId
        ) {
          return { kind: "stale" as const };
        }
        const locked =
          typeof scope.orders.lock === "function"
            ? await scope.orders.lock(draftOrderId)
            : await scope.orders.get(draftOrderId);
        if (
          !locked ||
          locked.customerPhone !== customer.phone ||
          !isUnquotedDraft(locked)
        ) {
          return { kind: "stale" as const };
        }
        const selected = degree as Degree;
        let updated: Order;
        try {
          updated = await scope.orders.updateDraft(draftOrderId, {
            degree: selected,
          });
        } catch (error) {
          if (isDomainError(error, "DEGREE_DISABLED")) {
            const degrees = await scope.orders.enabledDegrees();
            return { kind: "disabled" as const, degrees };
          }
          throw error;
        }
        if (updated.major === null) {
          await scope.conversations.save({
            chatId,
            step: "major",
            draftOrderId,
          });
          return { kind: "selected" as const, degree: selected, next: "major" };
        }
        if (updated.title === null) {
          await scope.conversations.save({
            chatId,
            step: "title",
            draftOrderId,
          });
          return { kind: "selected" as const, degree: selected, next: "title" };
        }
        return { kind: "selected" as const, degree: selected, next: "rush" };
      });
    } catch (error) {
      if (isDomainError(error, "PRICING_UNAVAILABLE")) {
        await send(
          chatId,
          error instanceof DomainError
            ? error.message
            : PRICING_UNAVAILABLE_MESSAGE,
        );
        return;
      }
      if (
        isDomainError(error, "INVALID_INPUT") ||
        isDomainError(error, "INVALID_STATE_TRANSITION")
      ) {
        await send(chatId, STALE_CALLBACK_MESSAGE);
        return;
      }
      throw error;
    }

    if (result.kind === "stale") {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    if (result.kind === "disabled") {
      if (result.degrees.length === 0) {
        await send(chatId, DEGREE_PAUSED_MESSAGE);
        return;
      }
      await send(chatId, DEGREE_DISABLED_MESSAGE);
      await send(
        chatId,
        await degreePromptText(),
        degreeKeyboard(result.degrees),
      );
      return;
    }
    if (result.next === "major") {
      await askMajor(chatId, draftOrderId, result.degree);
      return;
    }
    if (result.next === "title") {
      await askTitle(chatId, draftOrderId);
      return;
    }
    await askRushOffer(chatId, draftOrderId);
  }

  async function submitMajor(chatId: string, draftOrderId: string, major: string) {
    let updated: Order;
    try {
      updated = await uow.run((scope) =>
        scope.orders.updateDraft(draftOrderId, { major }),
      );
    } catch (error) {
      if (!isDomainError(error, "INVALID_INPUT")) throw error;
      await send(chatId, INVALID_INPUT_MESSAGE);
      await send(
        chatId,
        (await expandedPricing()) ? MAJOR_PROMPT_FIVE_DEGREES : MAJOR_PROMPT,
      );
      return;
    }

    if (updated.title !== null) {
      await askRushOffer(chatId, draftOrderId);
      return;
    }
    await askTitle(chatId, draftOrderId);
  }

  async function chooseMajor(chatId: string, draftOrderId: string, major: string) {
    try {
      await uow.run((scope) => scope.orders.updateDraft(draftOrderId, { major: major as Major }));
    } catch (error) {
      if (!isDomainError(error, "INVALID_INPUT")) throw error;
      await send(chatId, INVALID_INPUT_MESSAGE);
      return;
    }

    await askTitle(chatId, draftOrderId);
  }

  const FINAL_PAYMENT_INVOICE_LABEL = "تسویه نهایی نگارش پروپوزال";

  async function attemptMessage(payload: OutgoingMessage) {
    try {
      await gateway.sendMessage(payload);
    } catch (error) {
      logger?.warn("notification_immediate_failed", {
        module: "notifications",
        operation: "sendMessage",
        error: error instanceof Error ? error : String(error),
      });
    }
  }

  const TELEGRAM_MESSAGE_JOB = { maxAttempts: 8, backoffMs: 5_000 } as const;
  const INVOICE_ENSURE_JOB = { maxAttempts: 8, backoffMs: 5_000 } as const;

  function depositPaymentMessage(chatId: string, invoice: Invoice): OutgoingMessage {
    return {
      chatId,
      text: DEPOSIT_PAYMENT_MESSAGE_TEXT,
      replyMarkup: {
        inline_keyboard: [
          [
            {
              text: DEPOSIT_PAYMENT_BUTTON_LABEL,
              url: invoice.telegramInvoiceLink,
            },
          ],
        ],
      },
    };
  }

  function buildDepositInvoiceEnsurePayload(
    orderId: string,
    chatId: string,
    freshMessageKey: boolean,
  ): InvoiceEnsurePayload {
    const invoiceId = idSource.next();
    const messageKey = freshMessageKey
      ? `invoice:${invoiceId}:resend:${idSource.next()}`
      : `invoice:${invoiceId}:send`;
    return { orderId, purpose: "deposit", invoiceId, chatId, messageKey };
  }

  function buildFinalPaymentInvoiceEnsurePayload(
    orderId: string,
    chatId: string,
    freshMessageKey: boolean,
  ): InvoiceEnsurePayload {
    const invoiceId = idSource.next();
    const messageKey = freshMessageKey
      ? `invoice:${invoiceId}:resend:${idSource.next()}`
      : `order:${orderId}:ready`;
    return {
      orderId,
      purpose: "final_payment",
      invoiceId,
      chatId,
      messageKey,
      readyNotice: !freshMessageKey,
    };
  }

  function buildRevisionFeeInvoiceEnsurePayload(
    request: RevisionRequest,
    chatId: string,
  ): InvoiceEnsurePayload {
    const invoiceId = idSource.next();
    return {
      orderId: request.orderId,
      purpose: "revision_fee",
      revisionRequestId: request.id,
      invoiceId,
      chatId,
      messageKey: `invoice:revision_fee:${request.id}:send`,
    };
  }

  function scheduleInvoiceEnsure(
    scope: OperationsScope,
    payload: InvoiceEnsurePayload,
  ): Promise<void> {
    const targetId =
      payload.purpose === "revision_fee"
        ? payload.revisionRequestId
        : payload.orderId;
    if (!targetId) throw new Error("Invalid invoice.ensure target");
    return scope.scheduler.schedule({
      kind: "invoice.ensure",
      dedupeKey: `invoice:${payload.purpose}:${targetId}:ensure`,
      runAt: clock.now(),
      payload,
      ...INVOICE_ENSURE_JOB,
    });
  }

  async function scheduleInvoicePaymentMessage(
    scope: OperationsScope,
    invoice: Invoice,
    dedupeKey: string,
    message: OutgoingMessage,
    minimumRunAt?: Date,
  ): Promise<void> {
    const base =
      minimumRunAt && minimumRunAt.getTime() > clock.now().getTime()
        ? minimumRunAt
        : clock.now();
    const offsetMs = invoice.purpose === "deposit" ? 1 : 0;
    await scope.scheduler.schedule({
      kind: "telegram.send_message",
      dedupeKey,
      runAt: new Date(base.getTime() + offsetMs),
      payload: {
        ...message,
        invoiceCheck: {
          orderId: invoice.orderId,
          invoiceId: invoice.id,
          purpose: invoice.purpose,
          revisionRequestId: invoice.revisionRequestId,
        },
      },
      ...TELEGRAM_MESSAGE_JOB,
    });
  }

  async function invoiceTargetEligible(
    scope: OperationsScope,
    target: {
      orderId: string;
      purpose: "deposit" | "final_payment" | "revision_fee";
      revisionRequestId?: string | null;
    },
  ): Promise<{ amountStars: number } | null> {
    if (target.purpose === "revision_fee") {
      const revisions = availableRevisions(scope);
      const revisionRequestId = target.revisionRequestId ?? null;
      if (!revisions || !revisionRequestId) return null;
      const request = await revisions.get(revisionRequestId);
      if (!request || request.orderId !== target.orderId) return null;
      if (request.status !== "submitted" || !request.feeRequired) return null;
      const feeStars = request.feeStars;
      if (!Number.isInteger(feeStars) || (feeStars ?? 0) <= 0) return null;
      const order = await scope.orders.get(target.orderId);
      if (!order || order.state !== "delivered") return null;
      const applied = await scope.payments.findApplied({
        orderId: target.orderId,
        purpose: "revision_fee",
        revisionRequestId,
      });
      if (applied) return null;
      return { amountStars: feeStars as number };
    }

    const order = await scope.orders.get(target.orderId);
    if (!order) return null;
    let amountStars: number;
    if (target.purpose === "deposit") {
      if (!isCompleteDraft(order)) return null;
      amountStars = order.depositStars;
    } else {
      if (
        order.state !== "awaiting_final_payment" ||
        order.finalPaymentStars === null
      ) {
        return null;
      }
      amountStars = order.finalPaymentStars;
    }
    const applied = await scope.payments.findApplied({
      orderId: target.orderId,
      purpose: target.purpose,
    });
    if (applied) return null;
    return { amountStars };
  }

  function invoiceEnsureMessage(
    payload: InvoiceEnsurePayload,
    invoice: Invoice,
  ): OutgoingMessage {
    if (payload.purpose === "deposit") {
      return depositPaymentMessage(payload.chatId, invoice);
    }
    if (payload.purpose === "revision_fee") {
      return {
        chatId: payload.chatId,
        ...revisionFeePaymentMessage(invoice),
      };
    }
    return {
      chatId: payload.chatId,
      ...(payload.readyNotice
        ? readyNotice(invoice)
        : finalPaymentMessage(invoice)),
    };
  }

  async function runInvoiceEnsure(
    payload: InvoiceEnsurePayload,
    options: { minimumRunAt?: Date } = {},
  ): Promise<OutgoingMessage | null> {
    if (
      !payload ||
      (payload.purpose !== "deposit" &&
        payload.purpose !== "final_payment" &&
        payload.purpose !== "revision_fee") ||
      typeof payload.orderId !== "string" ||
      typeof payload.invoiceId !== "string" ||
      typeof payload.chatId !== "string" ||
      (payload.purpose === "revision_fee" &&
        (typeof payload.revisionRequestId !== "string" ||
          payload.revisionRequestId.length === 0))
    ) {
      throw new Error("Invalid invoice.ensure job payload");
    }
    const target =
      payload.purpose === "revision_fee"
        ? {
            orderId: payload.orderId,
            purpose: payload.purpose,
            revisionRequestId: payload.revisionRequestId!,
          }
        : {
            orderId: payload.orderId,
            purpose: payload.purpose,
          };
    const encodedPayload = invoicePayload(payload.invoiceId);
    const messageKey =
      typeof payload.messageKey === "string" && payload.messageKey.length > 0
        ? payload.messageKey
        : `invoice:${payload.invoiceId}:send`;

    const initial = await uow.run(async (scope) => {
      const eligible = await invoiceTargetEligible(scope, target);
      if (!eligible) return null;
      const existing = await scope.payments.getInvoiceForTargetForUpdate(target);
      if (!existing) return { eligible };
      const message = invoiceEnsureMessage(payload, existing);
      await scheduleInvoicePaymentMessage(
        scope,
        existing,
        messageKey,
        message,
        options.minimumRunAt,
      );
      return { message };
    });
    if (!initial) return null;
    if ("message" in initial) return initial.message ?? null;

    const link = await gateway.createInvoiceLink({
      currency: INVOICE_CURRENCY,
      prices: [
        {
          label:
            payload.purpose === "final_payment"
              ? FINAL_PAYMENT_INVOICE_LABEL
              : payload.purpose === "revision_fee"
                ? REVISION_FEE_LABEL
                : DEPOSIT_INVOICE_LABEL,
          amount: initial.eligible.amountStars,
        },
      ],
      payload: encodedPayload,
    });

    const finalized = await uow.run(async (scope) => {
      const eligible = await invoiceTargetEligible(scope, target);
      if (!eligible) return null;
      const existing = await scope.payments.getInvoiceForTargetForUpdate(target);
      if (existing) return { message: null as OutgoingMessage | null };
      const result = await scope.payments.createInvoiceIfAbsent({
        id: payload.invoiceId,
        target,
        amountStars: eligible.amountStars,
        link,
        payload: encodedPayload,
      });
      if (!result.inserted) return { message: null as OutgoingMessage | null };
      const message = invoiceEnsureMessage(payload, result.invoice);
      await scheduleInvoicePaymentMessage(
        scope,
        result.invoice,
        messageKey,
        message,
        options.minimumRunAt,
      );
      return { message };
    });
    return finalized?.message ?? null;
  }

  async function attemptInvoiceEnsure(
    payload: InvoiceEnsurePayload,
    options: { rethrow: boolean },
  ): Promise<void> {
    try {
      const message = await runInvoiceEnsure(payload);
      if (message) await attemptMessage(message);
    } catch (error) {
      logger?.warn("invoice_ensure_immediate_failed", {
        module: "payments",
        operation: "handleJob",
        error: error instanceof Error ? error : String(error),
      });
      if (options.rethrow) throw error;
    }
  }



  async function requestDepositPayment(chatId: string) {
    const conversation = await uow.run((scope) => scope.conversations.get(chatId));
    const draftOrderId = conversation?.draftOrderId;
    if (!draftOrderId) {
      await send(chatId, NO_DRAFT_MESSAGE);
      return;
    }

    const order = await uow.run((scope) => scope.orders.get(draftOrderId));
    if (!isCompleteDraft(order)) {
      throw new DomainError("ORDER_INCOMPLETE", ORDER_INCOMPLETE_MESSAGE);
    }

    const invoice = await uow.run((scope) =>
      ensureInvoice({
        payments: scope.payments,
        gateway,
        idSource,
        target: { orderId: order.id, purpose: "deposit" },
        amountStars: order.depositStars,
        label: DEPOSIT_INVOICE_LABEL,
      }),
    );
    const message = depositPaymentMessage(chatId, invoice);
    await send(chatId, message.text, message.replyMarkup);
  }

  function parseRushChoice(
    raw: string,
  ): { offerId: string; rush: boolean } | null {
    const parts = raw.split(":");
    if (parts.length !== 2) return null;
    const [offerId, option] = parts;
    if (!offerId || (option !== "no" && option !== "yes")) return null;
    return { offerId, rush: option === "yes" };
  }

  async function chooseRush(chatId: string, rawValue: string) {
    const parsed = parseRushChoice(rawValue);
    if (!parsed) {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }

    let result:
      | { kind: "stale" }
      | { kind: "changed"; offerId: string; options: PriceOptions }
      | { kind: "bound"; order: Order; payload: InvoiceEnsurePayload };
    try {
      result = await uow.run(async (scope) => {
        const customer = await scope.customers.requireByChat(chatId);
        const conversation =
          typeof scope.conversations.lock === "function"
            ? await scope.conversations.lock(chatId)
            : await scope.conversations.get(chatId);
        if (
          !conversation ||
          conversation.step !== "rush" ||
          !conversation.draftOrderId ||
          conversation.offerId !== parsed.offerId ||
          conversation.offerVersion === null ||
          conversation.offerVersion === undefined
        ) {
          return { kind: "stale" as const };
        }
        const order = await scope.orders.get(conversation.draftOrderId);
        if (!order || order.customerPhone !== customer.phone) {
          return { kind: "stale" as const };
        }
        if (
          conversation.offerDegree != null &&
          conversation.offerDegree !== order.degree
        ) {
          return { kind: "stale" as const };
        }
        if (
          order.state !== "draft" ||
          order.university === null ||
          order.degree === null ||
          order.major === null ||
          order.title === null ||
          order.rush !== null ||
          order.quoteVersion !== null ||
          order.totalStars !== null ||
          order.depositStars !== null ||
          order.finalPaymentStars !== null
        ) {
          return { kind: "stale" as const };
        }
        const decision = await scope.orders.choose(
          order.id,
          conversation.offerVersion,
          parsed.rush,
          conversation.offerDegree ?? undefined,
        );
        if (decision.kind === "changed") {
          const offerId = idSource.next();
          await scope.conversations.save({
            chatId,
            step: "rush",
            draftOrderId: order.id,
            offerId,
            offerVersion: decision.options.version,
            offerDegree: order.degree,
          });
          return {
            kind: "changed" as const,
            offerId,
            options: decision.options,
          };
        }
        const frozen = decision.value;
        await scope.conversations.save({
          chatId,
          step: "quote",
          draftOrderId: frozen.id,
        });
        const payload = buildDepositInvoiceEnsurePayload(
          frozen.id,
          chatId,
          false,
        );
        await scheduleInvoiceEnsure(scope, payload);
        return { kind: "bound" as const, order: frozen, payload };
      });
    } catch (error) {
      if (isDomainError(error, "PRICING_UNAVAILABLE")) {
        await send(
          chatId,
          error instanceof DomainError
            ? error.message
            : PRICING_UNAVAILABLE_MESSAGE,
        );
        return;
      }
      if (
        isDomainError(error, "INVALID_STATE_TRANSITION") ||
        isDomainError(error, "ORDER_INCOMPLETE") ||
        isDomainError(error, "STALE_OFFER")
      ) {
        await send(chatId, STALE_CALLBACK_MESSAGE);
        return;
      }
      throw error;
    }

    if (result.kind === "stale") {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    if (result.kind === "changed") {
      await send(
        chatId,
        `${PRICES_CHANGED_MESSAGE}\n${rushOptionsText(result.options)}`,
        rushKeyboard(result.offerId),
      );
      return;
    }
    await send(chatId, quoteText(result.order));
    await attemptInvoiceEnsure(result.payload, { rethrow: true });
  }

  async function sendShop(chatId: string) {
    let resumed: { draft: Order } | { paused: boolean };
    try {
      resumed = await uow.run(async (scope) => {
        const customer = await scope.customers.requireByChat(chatId);
        const active = await scope.orders.findActiveForCustomer(customer.phone);
        if (active?.state === "draft") return { draft: active };
        const paused = await scope.orders.isIntakePaused();
        return { paused };
      });
    } catch (error) {
      if (isDomainError(error, "PRICING_UNAVAILABLE")) {
        await send(
          chatId,
          error instanceof DomainError
            ? error.message
            : PRICING_UNAVAILABLE_MESSAGE,
        );
        return;
      }
      throw error;
    }
    if ("draft" in resumed) {
      await send(
        chatId,
        orderDetailText(resumed.draft),
        orderActionsKeyboard(resumed.draft),
      );
      return;
    }
    if (resumed.paused) {
      await send(chatId, SHOP_PAUSED_NOTICE);
      return;
    }
    await send(chatId, SHOP_TEXT, declarationKeyboard());
  }

  async function showOrders(chatId: string) {
    const customer = await uow.run((scope) => scope.customers.requireByChat(chatId));
    const orders = await uow.run((scope) => scope.orders.listForCustomer(customer.phone));
    if (orders.length === 0) {
      await send(chatId, NO_ORDERS_MESSAGE);
      return;
    }
    const lines = ["سفارش‌های شما:"];
    const buttons: TelegramButton[][] = [];
    for (const order of orders) {
      const label = `${order.title ?? "سفارش بدون عنوان"} — ${ORDER_STATE_LABELS[order.state]}`;
      lines.push(`- ${label}`);
      buttons.push([
        { text: label, callback_data: `order:view:${order.id}` },
      ]);
    }
    await send(chatId, lines.join("\n"), { inline_keyboard: buttons });
  }

  async function orderVersions(
    scope: OperationsScope,
    orderId: string,
  ): Promise<DeliverableVersion[]> {
    if (
      !scope.deliverables ||
      typeof scope.deliverables.listVersions !== "function"
    ) {
      return [];
    }
    return scope.deliverables.listVersions(orderId);
  }

  async function loadOwnedOrder(
    chatId: string,
    orderId: string,
  ): Promise<{ customerPhone: string; order: Order } | null> {
    const customer = await uow.run((scope) => scope.customers.requireByChat(chatId));
    const order = await uow.run((scope) => scope.orders.get(orderId));
    if (!order || order.customerPhone !== customer.phone) {
      await send(chatId, ORDER_NOT_ACCESSIBLE_MESSAGE);
      return null;
    }
    return { customerPhone: customer.phone, order };
  }

  function availableRevisions(scope: OperationsScope): Revisions | null {
    const candidate = scope.revisions as Partial<Revisions> | undefined;
    return candidate && typeof candidate.findActiveForOrder === "function"
      ? (candidate as Revisions)
      : null;
  }

  async function showOrderDetail(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    const revisionState = await uow.run(async (scope) => {
      const hasReleasedDeliverable =
        owned.order.state === "delivered" &&
        (await orderVersions(scope, orderId)).some(
          (version) => version.deliveredAt !== null,
        );
      const revisions = availableRevisions(scope);
      const activeRevision = revisions
        ? await revisions.findActiveForOrder(orderId)
        : null;
      return {
        hasReleasedDeliverable,
        revisionsAvailable: Boolean(revisions),
        activeRevision,
      };
    });
    const lines = [orderDetailText(owned.order)];
    if (revisionState.activeRevision) {
      lines.push(revisionFeeStatusText(revisionState.activeRevision));
    }
    const actions = orderActionsKeyboard(
      owned.order,
      revisionState.hasReleasedDeliverable,
      revisionState.revisionsAvailable,
      revisionState.activeRevision,
    );
    if (actions) {
      await send(chatId, lines.join("\n"), actions);
    } else {
      await send(chatId, lines.join("\n"));
    }
  }

  async function loadOwnedRevision(chatId: string, requestId: string) {
    const customer = await uow.run((scope) => scope.customers.requireByChat(chatId));
    const info = await uow.run(async (scope) => {
      const revisions = availableRevisions(scope);
      if (!revisions) return null;
      const request = await revisions.get(requestId);
      if (!request) return null;
      const order = await scope.orders.get(request.orderId);
      return { request, order };
    });
    if (!info || !info.order || info.order.customerPhone !== customer.phone) {
      await send(chatId, ORDER_NOT_ACCESSIBLE_MESSAGE);
      return null;
    }
    return { request: info.request, order: info.order };
  }

  async function startRevisionIntake(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    const state = await uow.run(async (scope) => {
      const revisions = availableRevisions(scope);
      return {
        available: Boolean(revisions),
        active: revisions ? await revisions.findActiveForOrder(orderId) : null,
      };
    });
    if (!state.available || owned.order.state !== "delivered" || state.active) {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    await uow.run((scope) =>
      scope.conversations.save({
        chatId,
        step: "revision_intake",
        draftOrderId: orderId,
      }),
    );
    await send(chatId, REVISION_INTAKE_PROMPT);
  }

  async function editRevisionRequest(chatId: string, requestId: string) {
    const info = await loadOwnedRevision(chatId, requestId);
    if (!info) return;
    if (info.order.state !== "delivered" || info.request.status !== "submitted") {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    await uow.run((scope) =>
      scope.conversations.save({
        chatId,
        step: "revision_intake",
        draftOrderId: info.order.id,
      }),
    );
    await send(chatId, REVISION_INTAKE_PROMPT);
  }

  async function payRevisionFee(chatId: string, requestId: string) {
    const info = await loadOwnedRevision(chatId, requestId);
    if (!info) return;
    const result = await uow.run(async (scope) => {
      const request = await scope.revisions?.get(requestId);
      if (!request || request.status !== "submitted") {
        return { reply: REVISION_FEE_STALE_MESSAGE, payload: null };
      }
      if (!request.feeRequired) {
        return { reply: REVISION_FEE_NOT_REQUIRED_MESSAGE, payload: null };
      }
      const applied = await scope.payments.findApplied({
        orderId: request.orderId,
        purpose: "revision_fee",
        revisionRequestId: request.id,
      });
      if (applied) {
        return { reply: REVISION_FEE_ALREADY_PAID_MESSAGE, payload: null };
      }
      const payload = buildRevisionFeeInvoiceEnsurePayload(request, chatId);
      await scheduleInvoiceEnsure(scope, payload);
      return { reply: null, payload };
    });
    if (result.reply) {
      await send(chatId, result.reply);
      return;
    }
    if (result.payload) {
      await attemptInvoiceEnsure(result.payload, { rethrow: true });
    }
  }

  async function withdrawRevisionRequest(chatId: string, requestId: string) {
    const info = await loadOwnedRevision(chatId, requestId);
    if (!info) return;
    if (info.order.state !== "delivered" || info.request.status !== "submitted") {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    try {
      await uow.run(async (scope) => {
        const revisions = availableRevisions(scope);
        if (!revisions) {
          throw new DomainError("REVISION_NOT_EDITABLE", STALE_CALLBACK_MESSAGE);
        }
        await revisions.withdraw(requestId);
        await scope.conversations.save({ chatId, step: null, draftOrderId: null });
      });
    } catch (error) {
      if (
        isDomainError(error, "REVISION_NOT_EDITABLE") ||
        isDomainError(error, "INVALID_STATE_TRANSITION")
      ) {
        await send(chatId, STALE_CALLBACK_MESSAGE);
        return;
      }
      throw error;
    }
    await send(chatId, REVISION_WITHDRAWN_MESSAGE);
  }

  function revisionContentFromUpdate(update: TelegramUpdate): RevisionContentInput {
    const text = (update.text ?? "").trim();
    if (update.document) {
      return text.length > 0
        ? { text, docx: update.document }
        : { docx: update.document };
    }
    return { text };
  }

  async function handleRevisionIntakeMessage(
    chatId: string,
    orderId: string,
    update: TelegramUpdate,
  ) {
    const state = await uow.run(async (scope) => {
      const revisions = availableRevisions(scope);
      if (!revisions) return { stale: true, active: null };
      const order = await scope.orders.get(orderId);
      if (!order || order.state !== "delivered") return { stale: true, active: null };
      const active = await revisions.findActiveForOrder(orderId);
      if (active && active.status !== "submitted") return { stale: true, active: null };
      return { stale: false, active };
    });
    if (state.stale) {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }

    const content = revisionContentFromUpdate(update);
    try {
      const result = await uow.run(async (scope) => {
        const revisions = availableRevisions(scope);
        if (!revisions) return { stale: true as const };
        if (typeof scope.conversations.lock === "function") {
          await scope.conversations.lock(chatId);
        }
        const order = scope.orders.lock
          ? await scope.orders.lock(orderId)
          : await scope.orders.get(orderId);
        if (!order || order.state !== "delivered") {
          return { stale: true as const };
        }
        const active = await revisions.findActiveForOrder(orderId);
        if (active && active.status !== "submitted") {
          return { stale: true as const };
        }
        let request: RevisionRequest;
        let updated = false;
        if (active) {
          request = await revisions.updateContent(active.id, content);
          updated = true;
        } else {
          request = await revisions.submit(orderId, content);
        }
        if (content.docx) {
          await scope.scheduler.schedule({
            kind: "telegram.send_document",
            dedupeKey: `revision:${request.id}:docx:${request.docxFileUniqueId}`,
            runAt: clock.now(),
            payload: {
              revisionRequestId: request.id,
              chatId: managerChatId ?? "",
              fileId: request.docxFileId,
              fileName: request.docxFileName,
            },
            maxAttempts: 8,
            backoffMs: 5_000,
          });
        }
        let ensurePayload: InvoiceEnsurePayload | null = null;
        if (!updated && request.feeRequired) {
          ensurePayload = buildRevisionFeeInvoiceEnsurePayload(request, chatId);
          await scheduleInvoiceEnsure(scope, ensurePayload);
        }
        return { stale: false as const, request, updated, ensurePayload };
      });
      if (result.stale) {
        await send(chatId, STALE_CALLBACK_MESSAGE);
        return;
      }
      if (result.ensurePayload) {
        await attemptInvoiceEnsure(result.ensurePayload, { rethrow: true });
      }
      const replyMarkup =
        result.request.status === "submitted" && result.request.feeRequired
          ? revisionFeePayKeyboard(result.request.id)
          : undefined;
      await send(
        chatId,
        revisionSavedReply(result.request, result.updated),
        replyMarkup,
      );
    } catch (error) {
      if (isDomainError(error, "PRICING_UNAVAILABLE")) {
        await send(
          chatId,
          error instanceof DomainError
            ? error.message
            : PRICING_UNAVAILABLE_MESSAGE,
        );
        return;
      }
      if (
        error instanceof Error &&
        REVISION_INTAKE_ERROR_CODES.has((error as { code?: string }).code ?? "")
      ) {
        await send(chatId, error.message);
        return;
      }
      throw error;
    }
  }

  async function startDegreeSwitch(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    if (!isUnquotedDraft(owned.order)) {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    await askDegree(chatId, orderId);
  }

  async function resumeOrder(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    if (owned.order.state !== "draft") {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    const order = owned.order;
    if (order.university === null) return askUniversity(chatId, order.id);
    if (order.degree === null) return askDegree(chatId, order.id);
    if (order.major === null) return askMajor(chatId, order.id, order.degree);
    if (order.title === null) return askTitle(chatId, order.id);
    if (typeof order.rush !== "boolean") return askRushOffer(chatId, order.id);
    await send(chatId, orderDetailText(order), orderActionsKeyboard(order));
  }

  async function cancelDraftOrder(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    try {
      await uow.run(async (scope) => {
        await scope.orders.cancel(orderId, "customer");
        if (scope.conversations.clear) {
          await scope.conversations.clear(chatId);
        } else {
          await scope.conversations.save({ chatId, step: null, draftOrderId: null });
        }
      });
    } catch (error) {
      if (isDomainError(error, "INVALID_STATE_TRANSITION")) {
        await send(chatId, STALE_CALLBACK_MESSAGE);
        return;
      }
      throw error;
    }
    await send(chatId, DRAFT_CANCELLED_MESSAGE);
  }

  async function cancelOrder(orderId: string) {
    return uow.run(async (scope) => {
      const cancelled = await scope.orders.cancel(orderId, "manager");
      if (scope.conversations.clearByDraftOrderId) {
        await scope.conversations.clearByDraftOrderId(orderId);
      }
      return cancelled;
    });
  }

  async function acceptOrder(orderId: string) {
    return uow.run(async (scope) => {
      const accepted = await scope.orders.accept(orderId);
      await scope.scheduler.schedule({
        kind: "order.deadline_due",
        dedupeKey: `order:${accepted.id}:deadline`,
        runAt: accepted.deadlineAt!,
        payload: { orderId: accepted.id },
        maxAttempts: 5,
        backoffMs: 60_000,
      });
      return accepted;
    });
  }

  async function handleDeadlineDue(orderId: string) {
    await uow.run((scope) => scope.orders.markDeadlineMissed(orderId));
  }

  async function confirmRevision(revisionId: string) {
    let unpaid = false;
    let ensurePayload: InvoiceEnsurePayload | null = null;
    const confirmed = await uow.run(async (scope) => {
      const revisions = availableRevisions(scope);
      if (!revisions) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_REQUEST_NOT_FOUND_MESSAGE);
      }
      const existing = await revisions.get(revisionId);
      if (!existing) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_REQUEST_NOT_FOUND_MESSAGE);
      }
      if (existing.status !== "submitted") {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_CONFIRMABLE_MESSAGE);
      }
      if (scope.orders.lock) {
        await scope.orders.lock(existing.orderId);
      }

      const free = await revisions.confirmFree(revisionId);
      if (free) {
        await scope.orders.enterRevision(existing.orderId);
        await scope.scheduler.schedule({
          kind: "revision.deadline_due",
          dedupeKey: `revision:${free.id}:deadline`,
          runAt: free.turnaroundDeadlineAt!,
          payload: { revisionRequestId: free.id },
          maxAttempts: 5,
          backoffMs: 60_000,
        });
        return free;
      }

      const feeRequest = await revisions.markFeeRequired(revisionId);
      const applied = await scope.payments.findApplied({
        orderId: feeRequest.orderId,
        purpose: "revision_fee",
        revisionRequestId: feeRequest.id,
      });
      if (!applied || applied.amountStars !== feeRequest.feeStars) {
        const order = await scope.orders.get(feeRequest.orderId);
        const chatId =
          order && scope.customers.findChatByPhone
            ? await scope.customers.findChatByPhone(order.customerPhone)
            : null;
        ensurePayload = buildRevisionFeeInvoiceEnsurePayload(
          feeRequest,
          chatId ?? "",
        );
        await scheduleInvoiceEnsure(scope, ensurePayload);
        unpaid = true;
        return null;
      }

      const paid = await revisions.confirmFee(revisionId);
      await scope.orders.enterRevision(feeRequest.orderId);
      await scope.scheduler.schedule({
        kind: "revision.deadline_due",
        dedupeKey: `revision:${paid.id}:deadline`,
        runAt: paid.turnaroundDeadlineAt!,
        payload: { revisionRequestId: paid.id },
        maxAttempts: 5,
        backoffMs: 60_000,
      });
      return paid;
    });
    if (unpaid) {
      if (ensurePayload) {
        await attemptInvoiceEnsure(ensurePayload, { rethrow: false });
      }
      throw new DomainError("REVISION_FEE_UNPAID", REVISION_FEE_UNPAID_MESSAGE);
    }
    return confirmed!;
  }

  async function uploadDeliverable(
    orderId: string,
    ref: TelegramFileRef,
  ): Promise<{ version: DeliverableVersion; order: Order }> {
    const result = await uow.run(async (scope) => {
      const existing = await scope.orders.get(orderId);
      if (!existing) {
        throw new DomainError("ORDER_NOT_FOUND", "سفارش یافت نشد.");
      }
      const revisions =
        existing.state === "in_revision" ? availableRevisions(scope) : null;
      if (existing.state === "in_revision" && revisions) {
        const request = await revisions.findActiveForOrder(orderId);
        if (!request || request.status !== "confirmed") {
          throw new DomainError(
            "REVISION_NOT_EDITABLE",
            REVISION_FULFIL_NOT_EDITABLE_MESSAGE,
          );
        }
        const version = await scope.deliverables.registerVersion({
          orderId,
          ref,
          revisionRequestId: request.id,
        });
        const delivered = await scope.deliverables.markDelivered(version.id);
        await revisions.fulfil(request.id);
        const order = await scope.orders.completeRevision(orderId);
        const chatId = scope.customers.findChatByPhone
          ? await scope.customers.findChatByPhone(order.customerPhone)
          : null;
        if (chatId !== null) {
          await scope.scheduler.schedule({
            kind: "telegram.send_document",
            dedupeKey: `deliver:${orderId}:${delivered.version}`,
            runAt: clock.now(),
            payload: {
              orderId,
              versionId: delivered.id,
              version: delivered.version,
              chatId,
            },
            ...TELEGRAM_MESSAGE_JOB,
          });
        }
        return { version: delivered, order, message: null };
      }
      if (
        existing.state !== "in_progress" &&
        existing.state !== "awaiting_final_payment"
      ) {
        throw new DomainError(
          "INVALID_STATE_TRANSITION",
          "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
        );
      }
      if (existing.state === "awaiting_final_payment") {
        const version = await scope.deliverables.registerVersion({ orderId, ref });
        return { version, order: existing, message: null };
      }

      const version = await scope.deliverables.registerVersion({ orderId, ref });
      const order = await scope.orders.attachReadyDeliverable(orderId);
      if (order.finalPaymentStars === null) {
        throw new DomainError("ORDER_INCOMPLETE", ORDER_INCOMPLETE_MESSAGE);
      }
      const chatId = scope.customers.findChatByPhone
        ? await scope.customers.findChatByPhone(order.customerPhone)
        : null;
      let payload: InvoiceEnsurePayload | null = null;
      if (chatId !== null) {
        payload = buildFinalPaymentInvoiceEnsurePayload(order.id, chatId, false);
        await scheduleInvoiceEnsure(scope, payload);
      }
      return { version, order, payload };
    });
    if (result.payload) {
      await attemptInvoiceEnsure(result.payload, { rethrow: true });
    }
    return { version: result.version, order: result.order };
  }

  async function editTitle(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    if (
      owned.order.state !== "draft" &&
      owned.order.state !== "awaiting_acceptance"
    ) {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    await uow.run((scope) =>
      scope.conversations.save({ chatId, step: "edit_title", draftOrderId: orderId }),
    );
    await send(chatId, EDIT_TITLE_PROMPT);
  }

  async function submitEditedTitle(chatId: string, orderId: string, title: string) {
    try {
      await uow.run((scope) => scope.orders.updateTitle(orderId, title));
    } catch (error) {
      if (isDomainError(error, "INVALID_INPUT")) {
        await send(chatId, INVALID_INPUT_MESSAGE);
        return;
      }
      if (isDomainError(error, "TITLE_LOCKED")) {
        await send(chatId, STALE_CALLBACK_MESSAGE);
        return;
      }
      throw error;
    }
    await uow.run((scope) =>
      scope.conversations.save({ chatId, step: null, draftOrderId: orderId }),
    );
    await send(chatId, TITLE_UPDATED_MESSAGE);
  }

  async function resendDepositPayment(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    if (owned.order.state !== "draft") {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    if (!isCompleteDraft(owned.order)) {
      await send(chatId, ORDER_INCOMPLETE_MESSAGE);
      return;
    }
    const payload = buildDepositInvoiceEnsurePayload(
      owned.order.id,
      chatId,
      true,
    );
    await uow.run((scope) => scheduleInvoiceEnsure(scope, payload));
    await attemptInvoiceEnsure(payload, { rethrow: false });
  }

  async function resendFinalPayment(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    if (owned.order.state !== "awaiting_final_payment") {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }
    if (owned.order.finalPaymentStars === null) {
      await send(chatId, ORDER_INCOMPLETE_MESSAGE);
      return;
    }
    const payload = await uow.run(async (scope) => {
      const next = buildFinalPaymentInvoiceEnsurePayload(
        owned.order.id,
        chatId,
        true,
      );
      await scheduleInvoiceEnsure(scope, next);
      return next;
    });
    await attemptInvoiceEnsure(payload, { rethrow: false });
  }

  async function resendDeliverableFiles(chatId: string, orderId: string) {
    const owned = await loadOwnedOrder(chatId, orderId);
    if (!owned) return;
    if (owned.order.state === "awaiting_final_payment") {
      await send(chatId, PAYMENT_REQUIRED_MESSAGE);
      return;
    }
    if (owned.order.state !== "delivered") {
      await send(chatId, STALE_CALLBACK_MESSAGE);
      return;
    }

    const released = await uow.run(async (scope) => {
      const versions = await orderVersions(scope, orderId);
      const candidates = versions.filter((version) => version.deliveredAt !== null);
      if (candidates.length === 0) return null;
      const current = candidates[candidates.length - 1];
      await scope.scheduler.schedule({
        kind: "telegram.send_document",
        dedupeKey: `deliver:${orderId}:${current.version}`,
        runAt: clock.now(),
        payload: {
          orderId,
          versionId: current.id,
          version: current.version,
          chatId,
        },
        ...TELEGRAM_MESSAGE_JOB,
      });
      return current;
    });
    if (!released) {
      await send(chatId, NO_RELEASED_DELIVERABLE_MESSAGE);
    }
  }

  async function handleMessage(update: TelegramUpdate) {
    const chatId = update.chatId;
    const text = (update.text ?? "").trim();

    if (text === "/start") {
      await send(chatId, MENU_TEXT, mainMenuKeyboard());
      return;
    }

    if (text === "سفارش‌های من") {
      await showOrders(chatId);
      return;
    }

    if (text === "فروشگاه") {
      await sendShop(chatId);
      return;
    }

    if (text === "پشتیبانی") {
      await uow.run((scope) => scope.customers.requireByChat(chatId));
      await send(chatId, supportReply());
      return;
    }

    if (text === "اطلاعات کاربری") {
      await send(chatId, await accountInfoReply(chatId));
      return;
    }

    const conversation = await uow.run((scope) => scope.conversations.get(chatId));
    if (conversation?.step === "revision_intake") {
      if (!conversation.draftOrderId) {
        await send(chatId, STALE_CALLBACK_MESSAGE);
        return;
      }
      await handleRevisionIntakeMessage(chatId, conversation.draftOrderId, update);
      return;
    }
    const draftOrderId = conversation?.draftOrderId;
    if (!draftOrderId) return;

    if (conversation.step === "university") {
      await submitUniversity(chatId, draftOrderId, text);
      return;
    }

    if (conversation.step === "major") {
      await submitMajor(chatId, draftOrderId, text);
      return;
    }

    if (conversation.step === "title") {
      await submitTitle(chatId, draftOrderId, text);
      return;
    }

    if (conversation.step === "edit_title") {
      await submitEditedTitle(chatId, draftOrderId, text);
    }
  }

  async function handleCallback(update: TelegramUpdate) {
    const chatId = update.chatId;
    const [kind, ...rest] = (update.data ?? "").split(":");
    const value = rest.join(":");

    if (kind === "decl") {
      await acceptDeclaration(chatId);
      return;
    }

    if (kind === "menu") {
      if (value === "shop") {
        await sendShop(chatId);
      } else if (value === "orders") {
        await showOrders(chatId);
      } else if (value === "support") {
        await uow.run((scope) => scope.customers.requireByChat(chatId));
        await send(chatId, supportReply());
      } else {
        await send(chatId, await accountInfoReply(chatId));
      }
      return;
    }

    if (kind === "order") {
      const [action, orderId = ""] = value.split(":");
      if (action === "view") {
        await showOrderDetail(chatId, orderId);
      } else if (action === "resume") {
        await resumeOrder(chatId, orderId);
      } else if (action === "switch") {
        await startDegreeSwitch(chatId, orderId);
      } else if (action === "cancel") {
        await cancelDraftOrder(chatId, orderId);
      } else if (action === "edit") {
        await editTitle(chatId, orderId);
      } else if (action === "deposit") {
        await resendDepositPayment(chatId, orderId);
      } else if (action === "final") {
        await resendFinalPayment(chatId, orderId);
      } else if (action === "files") {
        await resendDeliverableFiles(chatId, orderId);
      } else if (action === "revise") {
        await startRevisionIntake(chatId, orderId);
      }
      return;
    }

    if (kind === "revision") {
      const [action, ...idParts] = value.split(":");
      const requestId = idParts.join(":");
      if (action === "edit") {
        await editRevisionRequest(chatId, requestId);
      } else if (action === "withdraw") {
        await withdrawRevisionRequest(chatId, requestId);
      } else if (action === "pay") {
        await payRevisionFee(chatId, requestId);
      }
      return;
    }

    const conversation = await uow.run((scope) => scope.conversations.get(chatId));
    const draftOrderId = conversation?.draftOrderId;
    if (!draftOrderId) {
      await send(chatId, NO_DRAFT_MESSAGE);
      return;
    }

    if (kind === "degree") {
      await chooseDegree(chatId, draftOrderId, value);
      return;
    }

    if (kind === "major") {
      if (await expandedPricing()) {
        await send(chatId, STALE_CALLBACK_MESSAGE);
        return;
      }
      await chooseMajor(chatId, draftOrderId, value);
      return;
    }

    if (kind === "rush") {
      await chooseRush(chatId, value);
    }
  }

  async function handlePreCheckout(update: TelegramUpdate) {
    const preCheckoutQueryId = update.preCheckoutQueryId ?? "";
    const reject = (errorMessage: string) =>
      gateway.answerPreCheckoutQuery({ preCheckoutQueryId, ok: false, errorMessage });

    const invoice = await uow.run((scope) =>
      scope.payments.findInvoiceByPayload(update.invoicePayload ?? ""),
    );
    if (!invoice) return reject(INVOICE_NOT_FOUND_MESSAGE);

    const customer = await uow.run((scope) =>
      scope.customers.resolveByTelegramUser(update.userId),
    );
    let chatCustomer: { phone: string } | null = null;
    try {
      chatCustomer = await uow.run((scope) =>
        scope.customers.requireByChat(update.chatId),
      );
    } catch (error) {
      if (!isDomainError(error, "CUSTOMER_UNVERIFIED")) throw error;
    }
    const order = await uow.run((scope) => scope.orders.get(invoice.orderId));
    if (
      !customer ||
      !chatCustomer ||
      !order ||
      order.customerPhone !== customer.phone ||
      order.customerPhone !== chatCustomer.phone
    ) {
      return reject(INVOICE_OWNER_MESSAGE);
    }
    if (update.currency !== "XTR") return reject(CURRENCY_MESSAGE);
    if (update.totalAmount !== invoice.amountStars) return reject(AMOUNT_MESSAGE);

    if (invoice.purpose === "revision_fee") {
      const revision = await uow.run(async (scope) => {
        const revisions = availableRevisions(scope);
        if (!revisions || !invoice.revisionRequestId) return null;
        return revisions.get(invoice.revisionRequestId);
      });
      if (!revision || revision.orderId !== order.id) {
        return reject(REVISION_REQUEST_NOT_FOUND_MESSAGE);
      }
      if (order.state !== "delivered" || revision.status !== "submitted") {
        return reject(REVISION_FEE_STALE_MESSAGE);
      }
      if (!revision.feeRequired) {
        return reject(REVISION_FEE_NOT_REQUIRED_MESSAGE);
      }
      const frozenFee = revision.feeStars;
      if (
        !Number.isInteger(frozenFee) ||
        (frozenFee ?? 0) <= 0 ||
        invoice.amountStars !== frozenFee ||
        update.totalAmount !== frozenFee
      ) {
        return reject(AMOUNT_MESSAGE);
      }
      const applied = await uow.run((scope) =>
        scope.payments.findApplied({
          orderId: order.id,
          purpose: "revision_fee",
          revisionRequestId: revision.id,
        }),
      );
      if (applied) return reject(REVISION_FEE_ALREADY_PAID_MESSAGE);
      return gateway.answerPreCheckoutQuery({ preCheckoutQueryId, ok: true });
    }

    const payable =
      invoice.purpose === "deposit"
        ? isCompleteDraft(order)
        : invoice.purpose === "final_payment" &&
          order.state === "awaiting_final_payment";
    if (!payable) return reject(NOT_PAYABLE_MESSAGE);

    const frozenAmount =
      invoice.purpose === "deposit"
        ? order.depositStars
        : order.finalPaymentStars;
    if (
      frozenAmount === null ||
      update.totalAmount !== frozenAmount ||
      invoice.amountStars !== frozenAmount
    ) {
      return reject(AMOUNT_MESSAGE);
    }

    const applied = await uow.run((scope) =>
      scope.payments.findApplied({ orderId: order.id, purpose: invoice.purpose }),
    );
    if (applied) {
      return reject(
        invoice.purpose === "final_payment"
          ? FINAL_PAYMENT_ALREADY_PAID_MESSAGE
          : ALREADY_PAID_MESSAGE,
      );
    }

    return gateway.answerPreCheckoutQuery({ preCheckoutQueryId, ok: true });
  }

  function logPaymentAnomaly(
    reason: string,
    fields: Record<string, unknown>,
    requestId?: string,
  ) {
    logger?.warn("payment_anomaly", {
      event: "payment_anomaly",
      module: "webhook",
      operation: "handleUpdate",
      ...(requestId ? { requestId } : {}),
      reason,
      ...fields,
    });
  }

  async function orderCustomerMatches(
    scope: OperationsScope,
    order: Order | null,
    chatId: string,
    userId: string,
  ): Promise<boolean> {
    if (!order) return false;
    const customer = await scope.customers.resolveByTelegramUser(userId);
    let chatCustomer: { phone: string } | null = null;
    try {
      chatCustomer = await scope.customers.requireByChat(chatId);
    } catch (error) {
      if (!isDomainError(error, "CUSTOMER_UNVERIFIED")) throw error;
    }
    return (
      !!customer &&
      !!chatCustomer &&
      order.customerPhone === customer.phone &&
      order.customerPhone === chatCustomer.phone
    );
  }

  async function handleSuccessfulPayment(
    update: TelegramUpdate,
    context: { requestId?: string } = {},
  ) {
    const requestId = context.requestId;
    let settledReply: { chatId: string; text: string } | null = null;
    await uow.run(async (scope) => {
      const invoice = await scope.payments.findInvoiceByPayload(update.invoicePayload ?? "");
      if (!invoice) {
        logPaymentAnomaly(
          "unknown_invoice_payload",
          {
            invoicePayload: update.invoicePayload,
            telegramPaymentChargeId: update.telegramPaymentChargeId,
          },
          requestId,
        );
        return;
      }

      if (invoice.purpose === "revision_fee") {
        const revisions = availableRevisions(scope);
        const revision =
          revisions && invoice.revisionRequestId
            ? await revisions.get(invoice.revisionRequestId)
            : null;
        if (!revision) {
          logPaymentAnomaly(
            "revision_request_not_found",
            {
              invoicePayload: update.invoicePayload,
              telegramPaymentChargeId: update.telegramPaymentChargeId,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
              revisionRequestId: invoice.revisionRequestId,
            },
            requestId,
          );
          return;
        }

        const recorded = await scope.payments.recordSuccessfulPayment({
          id: idSource.next(),
          orderId: invoice.orderId,
          revisionRequestId: invoice.revisionRequestId,
          purpose: invoice.purpose,
          amountStars: update.totalAmount ?? 0,
          telegramPaymentChargeId: update.telegramPaymentChargeId ?? "",
          providerPaymentChargeId: update.providerPaymentChargeId ?? "",
          telegramUserId: update.userId,
          paidAt: clock.now(),
        });
        if (!recorded.isNew) return;

        if (
          update.currency !== "XTR" ||
          update.totalAmount !== invoice.amountStars
        ) {
          logPaymentAnomaly(
            "invoice_mismatch",
            {
              paymentId: recorded.payment.id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
            },
            requestId,
          );
          return;
        }

        const order = await scope.orders.get(invoice.orderId);
        if (
          !order ||
          !(await orderCustomerMatches(
            scope,
            order,
            update.chatId,
            update.userId,
          ))
        ) {
          logPaymentAnomaly(
            "order_not_payable",
            {
              paymentId: recorded.payment.id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
            },
            requestId,
          );
          return;
        }

        if (revision.orderId !== order.id) {
          logPaymentAnomaly(
            "revision_request_not_found",
            {
              invoicePayload: update.invoicePayload,
              telegramPaymentChargeId: update.telegramPaymentChargeId,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
              revisionRequestId: invoice.revisionRequestId,
            },
            requestId,
          );
          return;
        }

        const frozenFee = revision.feeStars;
        if (
          !Number.isInteger(frozenFee) ||
          (frozenFee ?? 0) <= 0 ||
          invoice.amountStars !== frozenFee ||
          update.totalAmount !== frozenFee
        ) {
          logPaymentAnomaly(
            "invoice_mismatch",
            {
              paymentId: recorded.payment.id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
            },
            requestId,
          );
          return;
        }

        if (
          order.state !== "delivered" ||
          revision.status !== "submitted" ||
          !revision.feeRequired
        ) {
          logPaymentAnomaly(
            "revision_fee_not_payable",
            {
              paymentId: recorded.payment.id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
              revisionRequestId: revision.id,
            },
            requestId,
          );
          return;
        }

        const applied = await scope.payments.findApplied({
          orderId: invoice.orderId,
          purpose: "revision_fee",
          revisionRequestId: revision.id,
        });
        if (applied) {
          logPaymentAnomaly(
            "revision_fee_already_applied",
            {
              paymentId: recorded.payment.id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
              revisionRequestId: revision.id,
            },
            requestId,
          );
          return;
        }

        await scope.payments.markApplied(recorded.payment.id);
        settledReply = {
          chatId: update.chatId,
          text: REVISION_FEE_RECORDED_MESSAGE,
        };
        return;
      }

      const recorded = await scope.payments.recordSuccessfulPayment({
        id: idSource.next(),
        orderId: invoice.orderId,
        revisionRequestId: invoice.revisionRequestId,
        purpose: invoice.purpose,
        amountStars: update.totalAmount ?? 0,
        telegramPaymentChargeId: update.telegramPaymentChargeId ?? "",
        providerPaymentChargeId: update.providerPaymentChargeId ?? "",
        telegramUserId: update.userId,
        paidAt: clock.now(),
      });
      if (!recorded.isNew) return;

      if (update.currency !== "XTR" || update.totalAmount !== invoice.amountStars) {
        logPaymentAnomaly(
          "invoice_mismatch",
          {
            paymentId: recorded.payment.id,
            invoiceId: invoice.id,
            orderId: invoice.orderId,
          },
          requestId,
        );
        return;
      }

      const order = await scope.orders.get(invoice.orderId);
      if (
        !order ||
        !(await orderCustomerMatches(scope, order, update.chatId, update.userId))
      ) {
        logPaymentAnomaly(
          "order_not_payable",
          {
            paymentId: recorded.payment.id,
            invoiceId: invoice.id,
            orderId: invoice.orderId,
          },
          requestId,
        );
        return;
      }

      if (invoice.purpose === "final_payment") {
        const frozenAmount = order.finalPaymentStars;
        if (order.state !== "awaiting_final_payment" || frozenAmount === null) {
          logPaymentAnomaly(
            "order_not_payable",
            {
              paymentId: recorded.payment.id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
            },
            requestId,
          );
          return;
        }

        if (
          invoice.amountStars !== frozenAmount ||
          update.totalAmount !== frozenAmount
        ) {
          logPaymentAnomaly(
            "invoice_mismatch",
            {
              paymentId: recorded.payment.id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
            },
            requestId,
          );
          return;
        }

        const applied = await scope.payments.findApplied({
          orderId: order.id,
          purpose: "final_payment",
        });
        if (applied) {
          logPaymentAnomaly(
            "final_payment_already_applied",
            {
              paymentId: recorded.payment.id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
            },
            requestId,
          );
          return;
        }

        const current = await scope.deliverables.currentVersion(order.id);
        if (!current) {
          throw new DomainError("DELIVERABLE_NOT_FOUND", "بستهٔ تحویل یافت نشد.");
        }

        await scope.payments.markApplied(recorded.payment.id);
        await scope.orders.recordFinalPayment(order.id);
        await scope.deliverables.markDelivered(current.id);
        await scope.scheduler.schedule({
          kind: "telegram.send_document",
          dedupeKey: `deliver:${order.id}:${current.version}`,
          runAt: clock.now(),
          payload: {
            orderId: order.id,
            versionId: current.id,
            version: current.version,
            chatId: update.chatId,
          },
          ...TELEGRAM_MESSAGE_JOB,
        });
        return;
      }

      if (invoice.purpose !== "deposit" || !isCompleteDraft(order)) {
        logPaymentAnomaly(
          "order_not_payable",
          {
            paymentId: recorded.payment.id,
            invoiceId: invoice.id,
            orderId: invoice.orderId,
          },
          requestId,
        );
        return;
      }

      if (
        invoice.amountStars !== order.depositStars ||
        update.totalAmount !== order.depositStars
      ) {
        logPaymentAnomaly(
          "invoice_mismatch",
          {
            paymentId: recorded.payment.id,
            invoiceId: invoice.id,
            orderId: invoice.orderId,
          },
          requestId,
        );
        return;
      }

      const applied = await scope.payments.findApplied({
        orderId: order.id,
        purpose: "deposit",
      });
      if (applied) {
        logPaymentAnomaly(
          "deposit_already_applied",
          {
            paymentId: recorded.payment.id,
            invoiceId: invoice.id,
            orderId: invoice.orderId,
          },
          requestId,
        );
        return;
      }

      await scope.payments.markApplied(recorded.payment.id);
      await scope.orders.recordDepositSettled(order.id);
      await scope.scheduler.schedule({
        kind: "telegram.send_message",
        dedupeKey: `order:${order.id}:deposit:paid`,
        runAt: clock.now(),
        payload: {
          chatId: update.chatId,
          text: "پرداخت پیش‌پرداخت شما ثبت شد و سفارش در انتظار تأیید مدیر است.",
        },
      });
    });
    if (settledReply) await gateway.sendMessage(settledReply);
  }

  async function handleSendDocumentJob(payload: {
    orderId: string;
    versionId: string;
    chatId: string;
  }) {
    const version = await uow.run(async (scope) => {
      const versions = await orderVersions(scope, payload.orderId);
      return versions.find((candidate) => candidate.id === payload.versionId) ?? null;
    });
    if (!version || version.deliveredAt === null) {
      throw new DomainError("DELIVERABLE_NOT_FOUND", "بستهٔ تحویل یافت نشد.");
    }
    await gateway.sendDocument({
      chatId: payload.chatId,
      fileId: version.telegramFileId,
      fileName: version.fileName,
    });
  }

  async function handleJob(job: {
    id?: string;
    kind: string;
    payload: unknown;
    runAt?: Date;
  }) {
    const jobId = job.id ?? "unknown";
    try {
      if (job.kind === "telegram.send_message") {
        const payload = job.payload as OutgoingMessage & {
          invoiceCheck?: {
            orderId?: string;
            purpose?: string;
            revisionRequestId?: string | null;
          };
        };
        let suppressed = false;
        if (payload?.invoiceCheck) {
          const check = payload.invoiceCheck;
          if (
            (check.purpose === "deposit" ||
              check.purpose === "final_payment" ||
              check.purpose === "revision_fee") &&
            typeof check.orderId === "string"
          ) {
            const eligible = await uow.run(async (scope) => {
              return (
                (await invoiceTargetEligible(scope, {
                  orderId: check.orderId!,
                  purpose: check.purpose as
                    | "deposit"
                    | "final_payment"
                    | "revision_fee",
                  revisionRequestId: check.revisionRequestId ?? null,
                })) !== null
              );
            });
            suppressed = !eligible;
          }
        }
        if (!suppressed) {
          const { invoiceCheck: _invoiceCheck, ...message } = payload as any;
          await gateway.sendMessage(message as OutgoingMessage);
        }
      } else if (job.kind === "invoice.ensure") {
        await runInvoiceEnsure(job.payload as InvoiceEnsurePayload, {
          minimumRunAt:
            job.runAt instanceof Date ? job.runAt : undefined,
        });
      } else if (job.kind === "revision.deadline_due") {
        const payload = job.payload as { revisionRequestId?: string };
        if (!payload?.revisionRequestId) {
          throw new Error("Invalid revision deadline job payload");
        }
        await uow.run(async (scope) => {
          const revisions = availableRevisions(scope);
          if (!revisions) {
            throw new DomainError("REVISION_NOT_FOUND", REVISION_REQUEST_NOT_FOUND_MESSAGE);
          }
          await revisions.markDeadlineMissed(payload.revisionRequestId!);
        });
      } else if (job.kind === "telegram.send_document") {
        const payload = job.payload as {
          fileId?: string;
          fileName?: string;
          chatId: string;
          orderId?: string;
          versionId?: string;
        };
        if (typeof payload?.fileId === "string") {
          await gateway.sendDocument({
            chatId: payload.chatId,
            fileId: payload.fileId,
            fileName: payload.fileName,
          });
        } else {
          await handleSendDocumentJob(
            payload as { orderId: string; versionId: string; chatId: string },
          );
        }
      } else {
        throw new Error(`Unsupported job kind: ${job.kind}`);
      }
      logger?.info("job_completed", {
        module: "jobs",
        operation: "handleJob",
        jobId,
        kind: job.kind,
      });
    } catch (error) {
      logger?.error("job_failed", {
        module: "jobs",
        operation: "handleJob",
        jobId,
        kind: job.kind,
        error,
      });
      throw error;
    }
  }

  return {
    handleUpdate(
      update: TelegramUpdate,
      context: { requestId?: string } = {},
    ) {
      if (update.kind === "pre_checkout_query") return handlePreCheckout(update);
      if (update.kind === "successful_payment") {
        return handleSuccessfulPayment(update, context);
      }
      return update.kind === "callback_query" ? handleCallback(update) : handleMessage(update);
    },
    requestDepositPayment,
    acceptOrder,
    uploadDeliverable,
    cancelOrder,
    confirmRevision,
    handleDeadlineDue,
    handleJob,
  };
}
