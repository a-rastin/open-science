import type { TelegramUpdate } from "./operations/index";

export interface ParsedTelegramUpdate {
  updateId: number;
  update: TelegramUpdate | null;
}

interface TelegramRawUpdate {
  update_id?: unknown;
  message?: any;
  callback_query?: any;
  pre_checkout_query?: any;
}

function asRecord(value: unknown): Record<string, any> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : null;
}

function idString(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  return "";
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function parseTelegramUpdate(raw: unknown): ParsedTelegramUpdate {
  const root = asRecord(raw);
  if (!root) throw new Error("Telegram update must be an object");
  const updateId = finiteNumber(root.update_id);
  if (updateId === undefined || !Number.isInteger(updateId)) {
    throw new Error("Telegram update_id is required");
  }

  const update = root as TelegramRawUpdate;
  const message = asRecord(update.message);
  if (message) {
    const chat = asRecord(message.chat);
    const from = asRecord(message.from);
    const chatId = idString(chat?.id);
    const userId = idString(from?.id ?? chat?.id);
    if (!chatId || !userId) throw new Error("Telegram message lacks chat or user id");

    const successfulPayment = asRecord(message.successful_payment);
    if (successfulPayment) {
      return {
        updateId,
        update: {
          updateId,
          kind: "successful_payment",
          chatId,
          userId,
          currency:
            typeof successfulPayment.currency === "string"
              ? successfulPayment.currency
              : undefined,
          totalAmount: finiteNumber(successfulPayment.total_amount),
          invoicePayload:
            typeof successfulPayment.invoice_payload === "string"
              ? successfulPayment.invoice_payload
              : undefined,
          telegramPaymentChargeId:
            typeof successfulPayment.telegram_payment_charge_id === "string"
              ? successfulPayment.telegram_payment_charge_id
              : undefined,
          providerPaymentChargeId:
            typeof successfulPayment.provider_payment_charge_id === "string"
              ? successfulPayment.provider_payment_charge_id
              : undefined,
        },
      };
    }

    const parsed: TelegramUpdate = {
      updateId,
      kind: "message",
      chatId,
      userId,
    };
    if (typeof message.text === "string") parsed.text = message.text;
    const contact = asRecord(message.contact);
    if (contact) {
      const phone = typeof contact.phone_number === "string" ? contact.phone_number.trim() : "";
      parsed.contact = {
        // Telegram can send the full international number without the E.164 prefix.
        phoneNumber: /^[1-9]/.test(phone) ? `+${phone}` : phone,
        userId: idString(contact.user_id),
      };
    }
    const document = asRecord(message.document);
    if (document) {
      parsed.document = {
        fileId: typeof document.file_id === "string" ? document.file_id : "",
        fileUniqueId:
          typeof document.file_unique_id === "string"
            ? document.file_unique_id
            : "",
        fileName: typeof document.file_name === "string" ? document.file_name : "",
        fileSize: finiteNumber(document.file_size) ?? 0,
      };
    }
    return { updateId, update: parsed };
  }

  const callback = asRecord(update.callback_query);
  if (callback) {
    const from = asRecord(callback.from);
    const messageRecord = asRecord(callback.message);
    const chat = asRecord(messageRecord?.chat);
    const userId = idString(from?.id);
    const chatId = idString(chat?.id ?? from?.id);
    if (!userId || !chatId) throw new Error("Telegram callback_query lacks user or chat id");
    return {
      updateId,
      update: {
        updateId,
        kind: "callback_query",
        chatId,
        userId,
        data: typeof callback.data === "string" ? callback.data : "",
        callbackQueryId: typeof callback.id === "string" ? callback.id : undefined,
      },
    };
  }

  const preCheckout = asRecord(update.pre_checkout_query);
  if (preCheckout) {
    const from = asRecord(preCheckout.from);
    const userId = idString(from?.id);
    if (!userId) throw new Error("Telegram pre_checkout_query lacks user id");
    return {
      updateId,
      update: {
        updateId,
        kind: "pre_checkout_query",
        chatId: userId,
        userId,
        preCheckoutQueryId:
          typeof preCheckout.id === "string" ? preCheckout.id : undefined,
        currency:
          typeof preCheckout.currency === "string" ? preCheckout.currency : undefined,
        totalAmount: finiteNumber(preCheckout.total_amount),
        invoicePayload:
          typeof preCheckout.invoice_payload === "string"
            ? preCheckout.invoice_payload
            : undefined,
      },
    };
  }

  // Unknown Telegram update kinds are acknowledged and marked processed without side effects.
  return { updateId, update: null };
}

export function normalizePhoneNumber(input: string): string | null {
  if (typeof input !== "string") return null;
  const normalized = input.trim().replace(/[\s-]+/g, "");
  if (!/^\+[1-9][0-9]{7,14}$/.test(normalized)) return null;
  return normalized;
}

export const VERIFICATION_PROMPT =
  "برای استفاده از فروشگاه، شمارهٔ موبایل خود را با دکمهٔ زیر به اشتراک بگذارید.";
export const VERIFICATION_BUTTON_LABEL = "اشتراک شمارهٔ موبایل";
export const VERIFICATION_SUCCESS_MESSAGE = "شمارهٔ موبایل شما با موفقیت تأیید شد.";
export const VERIFICATION_INVALID_MESSAGE =
  "شمارهٔ موبایل ارسال‌شده معتبر نیست. لطفاً شمارهٔ موبایل خود را دوباره به اشتراک بگذارید.";
export const VERIFICATION_FOREIGN_CONTACT_MESSAGE =
  "لطفاً فقط شمارهٔ موبایل خودتان را با دکمهٔ زیر به اشتراک بگذارید.";
