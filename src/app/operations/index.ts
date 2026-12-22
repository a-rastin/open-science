import {
  DEGREE_LABELS,
  DomainError,
  MAJOR_LABELS,
  MAJORS_BY_DEGREE,
  type Degree,
  type Major,
  type Order,
  type Orders,
} from "../../modules/ordering/index";
import type { Invoice, Payments } from "../../modules/payments/index";

export interface TelegramButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface ReplyMarkup {
  inline_keyboard: TelegramButton[][];
}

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
}

export interface OperationsGateway {
  sendMessage(input: {
    chatId: string;
    text: string;
    replyMarkup?: ReplyMarkup;
  }): Promise<{ messageId: number }>;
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
}

export interface OperationsScope {
  customers: {
    requireByChat(chatId: string): Promise<{ phone: string }>;
    resolveByTelegramUser(telegramUserId: string): Promise<{ phone: string } | null>;
  };
  conversations: {
    get(chatId: string): Promise<Conversation | null>;
    save(conversation: { chatId: string; step: string; draftOrderId: string }): Promise<void>;
  };
  orders: Orders;
  payments: Payments;
  scheduler: {
    schedule(job: {
      kind: string;
      dedupeKey: string;
      runAt: Date;
      payload: unknown;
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
  logger?: { warn(...args: unknown[]): void };
}

const SHOP_TEXT = [
  "فروشگاه",
  "",
  "سرویس موجود: نگارش پروپوزال",
  "",
  "پیش از شروع، لطفاً متن تعهدنامه را بخوانید. با زدن دکمهٔ «متن را خوانده و مفاد آن را می‌پذیرم» تأیید می‌کنید که متن را خوانده‌اید.",
].join("\n");

const UNIVERSITY_PROMPT = "نام دانشگاه محل تحصیل خود را بنویسید.";
const DEGREE_PROMPT = "لطفا مقطع تحصیلی خود را انتخاب کنید.";
const MAJOR_PROMPT = "رشتهٔ تحصیلی خود را انتخاب کنید.";
const TITLE_PROMPT = "عنوان پروپوزال خود را بنویسید.";
const RUSH_PROMPT = "زمان تحویل سفارش را انتخاب کنید.";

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

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

function toPersianDigits(value: number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

function isDomainError(error: unknown, code: string): boolean {
  return error instanceof Error && (error as { code?: string }).code === code;
}

function declarationKeyboard(): ReplyMarkup {
  return {
    inline_keyboard: [[{ text: "متن را خوانده و مفاد آن را می‌پذیرم", callback_data: "decl:accept" }]],
  };
}

function degreeKeyboard(): ReplyMarkup {
  return {
    inline_keyboard: (Object.keys(DEGREE_LABELS) as Degree[]).map((degree) => [
      { text: DEGREE_LABELS[degree], callback_data: `degree:${degree}` },
    ]),
  };
}

function majorKeyboard(degree: Degree): ReplyMarkup {
  return {
    inline_keyboard: MAJORS_BY_DEGREE[degree].map((major: Major) => [
      { text: MAJOR_LABELS[major], callback_data: `major:${major}` },
    ]),
  };
}

function rushKeyboard(): ReplyMarkup {
  return {
    inline_keyboard: [
      [
        { text: "عادی", callback_data: "rush:no" },
        { text: "عجله دارم", callback_data: "rush:yes" },
      ],
    ],
  };
}

function quoteText(order: Order): string {
  return [
    "پیش‌فاکتور سفارش شما:",
    `مبلغ کل: ${toPersianDigits(order.totalStars ?? 0)} ستاره`,
    `پیش‌پرداخت: ${toPersianDigits(order.depositStars ?? 0)} ستاره`,
    `تسویه نهایی: ${toPersianDigits(order.finalPaymentStars ?? 0)} ستاره`,
  ].join("\n");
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

export function createOperations({ uow, gateway, clock, idSource, logger }: OperationsDependencies) {
  function send(chatId: string, text: string, replyMarkup?: ReplyMarkup) {
    return gateway.sendMessage({ chatId, text, replyMarkup });
  }

  async function askUniversity(chatId: string, draftOrderId: string) {
    await uow.run((scope) =>
      scope.conversations.save({ chatId, step: "university", draftOrderId }),
    );
    await send(chatId, UNIVERSITY_PROMPT);
  }

  async function askDegree(chatId: string, draftOrderId: string) {
    await uow.run((scope) => scope.conversations.save({ chatId, step: "degree", draftOrderId }));
    await send(chatId, DEGREE_PROMPT, degreeKeyboard());
  }

  async function askTitle(chatId: string, draftOrderId: string) {
    await uow.run((scope) => scope.conversations.save({ chatId, step: "title", draftOrderId }));
    await send(chatId, TITLE_PROMPT);
  }

  async function askRush(chatId: string, draftOrderId: string) {
    await uow.run((scope) => scope.conversations.save({ chatId, step: "rush", draftOrderId }));
    await send(chatId, RUSH_PROMPT, rushKeyboard());
  }

  async function acceptDeclaration(chatId: string) {
    let draft: Order;
    try {
      draft = await uow.run(async (scope) => {
        const customer = await scope.customers.requireByChat(chatId);
        return scope.orders.createDraft(customer.phone);
      });
    } catch (error) {
      if (isDomainError(error, "ORDER_ACTIVE_EXISTS")) {
        await send(chatId, ACTIVE_ORDER_EXISTS_MESSAGE);
        return;
      }
      throw error;
    }

    await askUniversity(chatId, draft.id);
  }

  async function submitUniversity(chatId: string, draftOrderId: string, university: string) {
    try {
      await uow.run((scope) => scope.orders.updateDraft(draftOrderId, { university }));
    } catch (error) {
      if (!isDomainError(error, "INVALID_INPUT")) throw error;
      await send(chatId, INVALID_INPUT_MESSAGE);
      await send(chatId, UNIVERSITY_PROMPT);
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
      await send(chatId, TITLE_PROMPT);
      return;
    }

    await askRush(chatId, draftOrderId);
  }

  async function chooseDegree(chatId: string, draftOrderId: string, degree: string) {
    let updated: Order;
    try {
      updated = await uow.run((scope) =>
        scope.orders.updateDraft(draftOrderId, { degree: degree as Degree }),
      );
    } catch (error) {
      if (!isDomainError(error, "INVALID_INPUT")) throw error;
      await send(chatId, INVALID_INPUT_MESSAGE);
      await send(chatId, DEGREE_PROMPT, degreeKeyboard());
      return;
    }

    await uow.run((scope) => scope.conversations.save({ chatId, step: "major", draftOrderId }));
    await send(chatId, MAJOR_PROMPT, majorKeyboard(updated.degree as Degree));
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

  async function ensureDepositInvoice(order: Order & { depositStars: number }): Promise<Invoice> {
    const target = { orderId: order.id, purpose: "deposit" } as const;
    const existing = await uow.run((scope) => scope.payments.getInvoiceForTarget(target));
    if (existing) return existing;

    const id = idSource.next();
    const payload = `os:invoice:${id}`;
    const link = await gateway.createInvoiceLink({
      currency: "XTR",
      prices: [{ label: "پیش‌پرداخت نگارش پروپوزال", amount: order.depositStars }],
      payload,
    });

    return uow.run((scope) =>
      scope.payments.createInvoice({
        id,
        target,
        amountStars: order.depositStars,
        link,
        payload,
      }),
    );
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

    const invoice = await ensureDepositInvoice(order);
    await send(chatId, "پیش‌پرداخت سفارش شما آمادهٔ پرداخت است.", {
      inline_keyboard: [[{ text: "پرداخت پیش‌پرداخت", url: invoice.telegramInvoiceLink }]],
    });
  }

  async function chooseRush(chatId: string, draftOrderId: string, choice: string) {
    let updated: Order;
    try {
      updated = await uow.run((scope) =>
        scope.orders.updateDraft(draftOrderId, { rush: choice === "yes" }),
      );
    } catch (error) {
      if (!isDomainError(error, "INVALID_INPUT")) throw error;
      await send(chatId, INVALID_INPUT_MESSAGE);
      return;
    }

    await uow.run((scope) => scope.conversations.save({ chatId, step: "quote", draftOrderId }));
    await send(chatId, quoteText(updated));
    await requestDepositPayment(chatId);
  }

  async function handleMessage(update: TelegramUpdate) {
    const chatId = update.chatId;
    const text = (update.text ?? "").trim();

    if (text === "فروشگاه") {
      await uow.run((scope) => scope.customers.requireByChat(chatId));
      await send(chatId, SHOP_TEXT, declarationKeyboard());
      return;
    }

    const conversation = await uow.run((scope) => scope.conversations.get(chatId));
    const draftOrderId = conversation?.draftOrderId;
    if (!draftOrderId) return;

    if (conversation.step === "university") {
      await submitUniversity(chatId, draftOrderId, text);
      return;
    }

    if (conversation.step === "title") {
      await submitTitle(chatId, draftOrderId, text);
    }
  }

  async function handleCallback(update: TelegramUpdate) {
    const chatId = update.chatId;
    const [kind, value = ""] = (update.data ?? "").split(":");

    if (kind === "decl") {
      await acceptDeclaration(chatId);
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
      await chooseMajor(chatId, draftOrderId, value);
      return;
    }

    if (kind === "rush") {
      await chooseRush(chatId, draftOrderId, value);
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
    const order = await uow.run((scope) => scope.orders.get(invoice.orderId));
    if (!customer || !order || order.customerPhone !== customer.phone) {
      return reject(INVOICE_OWNER_MESSAGE);
    }
    if (update.currency !== "XTR") return reject(CURRENCY_MESSAGE);
    if (update.totalAmount !== invoice.amountStars) return reject(AMOUNT_MESSAGE);
    if (!isCompleteDraft(order)) return reject(NOT_PAYABLE_MESSAGE);

    const applied = await uow.run((scope) =>
      scope.payments.findApplied({ orderId: order.id, purpose: "deposit" }),
    );
    if (applied) return reject(ALREADY_PAID_MESSAGE);

    return gateway.answerPreCheckoutQuery({ preCheckoutQueryId, ok: true });
  }

  async function handleSuccessfulPayment(update: TelegramUpdate) {
    await uow.run(async (scope) => {
      const invoice = await scope.payments.findInvoiceByPayload(update.invoicePayload ?? "");
      if (!invoice) {
        logger?.warn({
          event: "payment_anomaly",
          reason: "unknown_invoice_payload",
          invoicePayload: update.invoicePayload,
          telegramPaymentChargeId: update.telegramPaymentChargeId,
        });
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
        logger?.warn({
          event: "payment_anomaly",
          reason: "invoice_mismatch",
          paymentId: recorded.payment.id,
          invoiceId: invoice.id,
          orderId: invoice.orderId,
        });
        return;
      }

      const order = await scope.orders.get(invoice.orderId);
      if (invoice.purpose !== "deposit" || !isCompleteDraft(order)) {
        logger?.warn({
          event: "payment_anomaly",
          reason: "order_not_payable",
          paymentId: recorded.payment.id,
          invoiceId: invoice.id,
          orderId: invoice.orderId,
        });
        return;
      }

      const applied = await scope.payments.findApplied({
        orderId: order.id,
        purpose: "deposit",
      });
      if (applied) {
        logger?.warn({
          event: "payment_anomaly",
          reason: "deposit_already_applied",
          paymentId: recorded.payment.id,
          invoiceId: invoice.id,
          orderId: invoice.orderId,
        });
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
  }

  return {
    handleUpdate(update: TelegramUpdate) {
      if (update.kind === "pre_checkout_query") return handlePreCheckout(update);
      if (update.kind === "successful_payment") return handleSuccessfulPayment(update);
      return update.kind === "callback_query" ? handleCallback(update) : handleMessage(update);
    },
    requestDepositPayment,
  };
}
