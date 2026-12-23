import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RecordingLogger,
  createTelegramGatewayForTest,
  serializeUnknown,
  telegramErrorClass,
} from "./spec-06-ticket-02-harness";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonResponse(payload: unknown, status: number) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function parseRequestBody(body: unknown): Record<string, unknown> {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return Object.fromEntries(new URLSearchParams(body).entries());
    }
  }
  if (body instanceof URLSearchParams) {
    return Object.fromEntries(body.entries());
  }
  if (body && typeof body === "object") {
    return body as Record<string, unknown>;
  }
  return {};
}

function requestUrl(input: unknown): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  if (input && typeof input === "object" && "url" in input) {
    return String((input as { url: unknown }).url);
  }
  return String(input);
}

function serializedLogs(logger: RecordingLogger): string {
  return logger.records
    .map((record) => record.args.map(serializeUnknown).join(" "))
    .join("\n");
}

describe("spec-06-ticket-02 Telegram Gateway refundStarPayment adapter", () => {
  it("posts a full-amount refund to Telegram with user id and charge id, bounded timeout, and no partial amount", async () => {
    const originalTimeout = AbortSignal.timeout.bind(AbortSignal);
    let requestedTimeoutMs: number | undefined;
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
      requestedTimeoutMs = ms;
      return originalTimeout(ms);
    });

    const fetchCalls: Array<{ url: string; init: any }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown, init: any) => {
        fetchCalls.push({ url: requestUrl(url), init });
        return jsonResponse({ ok: true, result: true }, 200);
      }),
    );

    const botToken = "123456789:TEST-BOT-TOKEN-REFUND";
    const logger = new RecordingLogger();
    const gateway = await createTelegramGatewayForTest({ botToken, logger });

    await gateway.refundStarPayment({
      userId: "987654321",
      telegramPaymentChargeId: "tg-charge-refund-1",
    });

    expect(fetchCalls).toHaveLength(1);
    const call = fetchCalls[0];
    expect(call.url).toBe(
      `https://api.telegram.org/bot${botToken}/refundStarPayment`,
    );
    expect(String(call.init?.method ?? "").toUpperCase()).toBe("POST");

    const body = parseRequestBody(call.init?.body);
    expect(String(body.user_id ?? "")).toBe("987654321");
    expect(body.telegram_payment_charge_id).toBe("tg-charge-refund-1");
    expect(body.amount).toBeUndefined();
    expect(body.total_amount).toBeUndefined();
    expect(body.stars).toBeUndefined();
    expect(body.partial_amount).toBeUndefined();

    expect(call.init?.signal).toBeInstanceOf(AbortSignal);
    expect(requestedTimeoutMs).toBeGreaterThan(0);
    expect(requestedTimeoutMs).toBeLessThanOrEqual(60_000);

    expect(serializedLogs(logger)).not.toContain(botToken);
  });

  it("maps a rate-limited Telegram response to a typed retryable error with error code and retry-after, without logging the bot token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            ok: false,
            error_code: 429,
            description: "Too Many Requests: retry after 7",
            parameters: { retry_after: 7 },
          },
          429,
        ),
      ),
    );

    const TelegramError = await telegramErrorClass();
    const botToken = "123456789:SECRET-RATE-LIMIT-TOKEN";
    const logger = new RecordingLogger();
    const gateway = await createTelegramGatewayForTest({ botToken, logger });

    let caught: any;
    try {
      await gateway.refundStarPayment({
        userId: "987654321",
        telegramPaymentChargeId: "tg-charge-429",
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(TelegramError);
    expect(caught.method).toBe("refundStarPayment");
    expect(caught.errorCode).toBe(429);
    expect(caught.retryable).toBe(true);
    expect(caught.retryAfterSeconds).toBe(7);
    expect(String(caught.message ?? "")).not.toContain(botToken);
    expect(String(caught.stack ?? "")).not.toContain(botToken);
    expect(serializedLogs(logger)).not.toContain(botToken);
  });

  it("maps a permanent Telegram rejection to a typed non-retryable error with its error code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            ok: false,
            error_code: 400,
            description: "Bad Request: USER_NOT_FOUND",
          },
          400,
        ),
      ),
    );

    const TelegramError = await telegramErrorClass();
    const gateway = await createTelegramGatewayForTest({
      botToken: "123456789:TEST-BOT-TOKEN-400",
      logger: new RecordingLogger(),
    });

    let caught: any;
    try {
      await gateway.refundStarPayment({
        userId: "987654321",
        telegramPaymentChargeId: "tg-charge-400",
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(TelegramError);
    expect(caught.method).toBe("refundStarPayment");
    expect(caught.errorCode).toBe(400);
    expect(caught.retryable).toBe(false);
    expect(caught.retryAfterSeconds ?? null).toBeNull();
  });
});
