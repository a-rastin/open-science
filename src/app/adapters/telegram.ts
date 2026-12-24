import { readFile } from "node:fs/promises";
import type { Logger } from "../logger";
import type { OperationsGateway, ReplyMarkup } from "../operations/index";
import type { TelegramFileRef } from "../../modules/deliverables/index";
import { TelegramError } from "../../modules/platform/index";

export const TELEGRAM_XTR_INVOICE_LIMITS = {
  minStars: 1,
  maxStars: 10_000,
} as const;

export const TELEGRAM_XTR_INVOICE_LIMITS_SOURCE =
  "https://core.telegram.org/bots/api#createinvoicelink";

export interface TelegramBotGateway extends OperationsGateway {
  readonly invoiceLimits: { minStars: number; maxStars: number };
  readonly invoiceLimitsSource: string;
  sendMessage(input: {
    chatId: string;
    text: string;
    replyMarkup?: ReplyMarkup;
    disableWebPagePreview?: boolean;
  }): Promise<{ messageId: number }>;
  sendDocument(
    input:
      | {
          chatId: string;
          fileId: string;
          fileName?: string;
          caption?: string;
        }
      | {
          chatId: string;
          uploadPath: string;
          fileName?: string;
          caption?: string;
        },
  ): Promise<TelegramFileRef>;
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
  answerCallbackQuery(input: {
    callbackQueryId: string;
    text?: string;
  }): Promise<void>;
  refundStarPayment(input: {
    userId: string;
    telegramPaymentChargeId: string;
  }): Promise<void>;
}

export function createTelegramBotGateway({
  botToken,
  logger,
}: {
  botToken: string;
  logger?: Logger;
}): TelegramBotGateway {
  const redact = (value: string) =>
    botToken ? value.split(botToken).join("[REDACTED]") : value;

  function logFailure(
    method: string,
    errorCode: number,
    retryable: boolean,
    retryAfterSeconds: number | null,
    description: string,
  ) {
    logger?.warn("telegram_request_failed", {
      module: "platform",
      operation: method,
      method,
      errorCode,
      retryable,
      retryAfterSeconds,
      description,
    });
  }

  async function request(
    method: string,
    init: { body: BodyInit; headers?: Record<string, string> },
    timeoutMs = 15_000,
  ): Promise<any> {
    const url = `https://api.telegram.org/bot${botToken}/${method}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: init.headers,
        body: init.body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const message = redact(error instanceof Error ? error.message : String(error));
      logFailure(method, 0, true, null, message);
      throw new TelegramError(0, message, {
        method,
        retryable: true,
        retryAfterSeconds: null,
      });
    }

    let payload: any = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || payload?.ok !== true) {
      const errorCode =
        typeof payload?.error_code === "number" ? payload.error_code : response.status;
      const retryAfterSeconds =
        typeof payload?.parameters?.retry_after === "number"
          ? payload.parameters.retry_after
          : null;
      const description = redact(
        typeof payload?.description === "string"
          ? payload.description
          : `Telegram ${method} failed with status ${response.status}`,
      );
      const retryable = errorCode === 429 || errorCode >= 500;
      logFailure(method, errorCode, retryable, retryAfterSeconds, description);
      throw new TelegramError(errorCode, description, {
        method,
        retryable,
        retryAfterSeconds,
      });
    }

    return payload.result;
  }

  function callJson(method: string, body: Record<string, unknown>) {
    return request(method, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  return {
    invoiceLimits: { ...TELEGRAM_XTR_INVOICE_LIMITS },
    invoiceLimitsSource: TELEGRAM_XTR_INVOICE_LIMITS_SOURCE,
    async sendMessage(input) {
      const body: Record<string, unknown> = {
        chat_id: input.chatId,
        text: input.text,
      };
      if (input.replyMarkup) body.reply_markup = input.replyMarkup;
      if (input.disableWebPagePreview) body.disable_web_page_preview = true;
      const result = await callJson("sendMessage", body);
      if (typeof result?.message_id !== "number") {
        throw new TelegramError(0, "Telegram sendMessage returned no message_id", {
          method: "sendMessage",
          retryable: false,
        });
      }
      return { messageId: result.message_id };
    },

    async sendDocument(input) {
      if ("uploadPath" in input) {
        const fileBytes = await readFile(input.uploadPath);
        const fileName = input.fileName ?? "file";
        const form = new FormData();
        form.append("chat_id", input.chatId);
        if (input.caption) form.append("caption", input.caption);
        form.append(
          "document",
          new Blob([fileBytes], { type: "application/octet-stream" }),
          fileName,
        );
        const result = await request(
          "sendDocument",
          { body: form },
          60_000,
        );
        const document = result?.document;
        if (!document?.file_id || !document?.file_unique_id) {
          throw new TelegramError(0, "Telegram sendDocument returned no document reference", {
            method: "sendDocument",
            retryable: false,
          });
        }
        return {
          chatId: String(result?.chat?.id ?? input.chatId),
          messageId: typeof result?.message_id === "number" ? result.message_id : 0,
          fileId: String(document.file_id),
          fileUniqueId: String(document.file_unique_id),
          fileName: String(document.file_name ?? fileName),
          fileSize:
            typeof document.file_size === "number"
              ? document.file_size
              : fileBytes.length,
        };
      }

      const body: Record<string, unknown> = {
        chat_id: input.chatId,
        document: input.fileId,
      };
      if (input.fileName) body.file_name = input.fileName;
      if (input.caption) body.caption = input.caption;
      const result = await callJson("sendDocument", body);
      const document = result?.document;
      if (!document?.file_id || !document?.file_unique_id) {
        throw new TelegramError(0, "Telegram sendDocument returned no document reference", {
          method: "sendDocument",
          retryable: false,
        });
      }
      return {
        chatId: String(result?.chat?.id ?? input.chatId),
        messageId: typeof result?.message_id === "number" ? result.message_id : 0,
        fileId: String(document.file_id),
        fileUniqueId: String(document.file_unique_id),
        fileName: String(document.file_name ?? input.fileName ?? "file"),
        fileSize:
          typeof document.file_size === "number" ? document.file_size : 0,
      };
    },

    async createInvoiceLink(input) {
      const result = await callJson("createInvoiceLink", {
        title: "پرداخت سفارش",
        description:
          input.prices.map((price) => `${price.label}: ${price.amount}`).join("\n") ||
          "پرداخت سفارش",
        payload: input.payload,
        currency: input.currency,
        prices: input.prices,
      });
      if (typeof result !== "string" || result.length === 0) {
        throw new TelegramError(0, "Telegram createInvoiceLink returned no link", {
          method: "createInvoiceLink",
          retryable: false,
        });
      }
      return result;
    },

    async answerPreCheckoutQuery(input) {
      const body: Record<string, unknown> = {
        pre_checkout_query_id: input.preCheckoutQueryId,
        ok: input.ok,
      };
      if (input.errorMessage) body.error_message = input.errorMessage;
      await callJson("answerPreCheckoutQuery", body);
    },

    async answerCallbackQuery(input) {
      const body: Record<string, unknown> = {
        callback_query_id: input.callbackQueryId,
      };
      if (input.text) body.text = input.text;
      await callJson("answerCallbackQuery", body);
    },

    async refundStarPayment(input) {
      const userId = /^\d+$/.test(input.userId) ? Number(input.userId) : input.userId;
      await callJson("refundStarPayment", {
        user_id: userId,
        telegram_payment_charge_id: input.telegramPaymentChargeId,
      });
    },
  };
}
