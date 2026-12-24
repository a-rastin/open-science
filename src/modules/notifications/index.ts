import type { Invoice } from "../payments/index";

export interface TelegramButton {
  text: string;
  callback_data?: string;
  url?: string;
  request_contact?: boolean;
  request_location?: boolean;
}

export interface ReplyMarkup {
  inline_keyboard?: TelegramButton[][];
  keyboard?: TelegramButton[][];
  resize_keyboard?: boolean;
  one_time_keyboard?: boolean;
}

export interface MessageContent {
  text: string;
  replyMarkup: ReplyMarkup;
}

export interface OutgoingMessage extends MessageContent {
  chatId: string;
}

export const READY_NOTICE_TEXT = "پروپوزال شما آماده است!";
export const FINAL_PAYMENT_LABEL = "پرداخت تسویه";
export const REVISION_FEE_PAYMENT_LABEL = "پرداخت هزینه بازنگری";

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function toPersianDigits(value: number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

function finalPaymentAction(invoice: Invoice): ReplyMarkup {
  return {
    inline_keyboard: [
      [{ text: FINAL_PAYMENT_LABEL, url: invoice.telegramInvoiceLink }],
    ],
  };
}

export function readyNotice(invoice: Invoice): MessageContent {
  return {
    text: [
      READY_NOTICE_TEXT,
      `تسویه نهایی: ${toPersianDigits(invoice.amountStars)} ستاره`,
      "برای دریافت فایل‌ها مبلغ تسویه نهایی را پرداخت کنید.",
    ].join("\n"),
    replyMarkup: finalPaymentAction(invoice),
  };
}

export function finalPaymentMessage(invoice: Invoice): MessageContent {
  return {
    text: [
      "تسویه نهایی سفارش شما آمادهٔ پرداخت است.",
      `مبلغ: ${toPersianDigits(invoice.amountStars)} ستاره`,
    ].join("\n"),
    replyMarkup: finalPaymentAction(invoice),
  };
}

export function revisionFeePaymentMessage(invoice: Invoice): MessageContent {
  return {
    text: [
      "هزینهٔ بازنگری سفارش شما آمادهٔ پرداخت است.",
      `مبلغ: ${toPersianDigits(invoice.amountStars)} ستاره`,
    ].join("\n"),
    replyMarkup: {
      inline_keyboard: [
        [{ text: REVISION_FEE_PAYMENT_LABEL, url: invoice.telegramInvoiceLink }],
      ],
    },
  };
}
