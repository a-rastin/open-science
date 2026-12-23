export interface TelegramGatewayLogger {
  warn?(...args: unknown[]): void;
}

export interface TelegramRefundInput {
  userId: string;
  telegramPaymentChargeId: string;
}

export interface TelegramErrorOptions {
  method?: string;
  retryable?: boolean;
  retryAfterSeconds?: number | null;
}

export class TelegramError extends Error {
  readonly method: string;
  readonly errorCode: number;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | null;

  constructor(
    errorCode: number,
    message: string,
    options: TelegramErrorOptions = {},
  ) {
    super(message);
    this.name = "TelegramError";
    this.method = options.method ?? "telegram";
    this.errorCode = errorCode;
    this.retryable =
      options.retryable ?? (errorCode === 429 || errorCode >= 500);
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}

export interface TelegramGateway {
  refundStarPayment(input: TelegramRefundInput): Promise<void>;
}

export function createTelegramGateway({
  botToken,
  logger,
}: {
  botToken: string;
  logger?: TelegramGatewayLogger;
}): TelegramGateway {
  const redact = (value: string) =>
    botToken ? value.split(botToken).join("[REDACTED]") : value;

  async function call(
    method: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    const url = `https://api.telegram.org/bot${botToken}/${method}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      const message = redact(
        error instanceof Error ? error.message : String(error),
      );
      logger?.warn?.("telegram_request_failed", { method, message });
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

    if (!response.ok || payload?.ok === false) {
      const errorCode =
        typeof payload?.error_code === "number"
          ? payload.error_code
          : response.status;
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
      logger?.warn?.("telegram_request_failed", {
        method,
        errorCode,
        retryable,
        retryAfterSeconds,
        description,
      });
      throw new TelegramError(errorCode, description, {
        method,
        retryable,
        retryAfterSeconds,
      });
    }

    return payload?.result;
  }

  return {
    async refundStarPayment(input) {
      await call("refundStarPayment", {
        user_id: input.userId,
        telegram_payment_charge_id: input.telegramPaymentChargeId,
      });
    },
  };
}
