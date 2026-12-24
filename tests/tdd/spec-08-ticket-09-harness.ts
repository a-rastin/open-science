import {
  TELEGRAM_XTR_INVOICE_LIMITS,
  TELEGRAM_XTR_INVOICE_LIMITS_SOURCE,
} from "../../src/app/adapters/telegram";
import { operatorRunbookText } from "./spec-07-ticket-08-harness";

export {
  TELEGRAM_XTR_INVOICE_LIMITS,
  TELEGRAM_XTR_INVOICE_LIMITS_SOURCE,
  operatorRunbookText,
};

export const ORDINARY_XTR_LIMITS = { minStars: 1, maxStars: 10_000 } as const;
export const ORDINARY_XTR_SOURCE =
  "https://core.telegram.org/bots/api#createinvoicelink";
