import { afterEach, describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DEFAULT_IP,
  SENSITIVE,
  SESSION_COOKIE,
  assertNoSensitiveValues,
  cleanupCreatedTempDirs,
  cookieValue,
  createLoggingWorld,
  findCookie,
} from "./spec-07-ticket-02-harness";

afterEach(() => {
  cleanupCreatedTempDirs();
});

describe("spec-07-ticket-02 logger wiring across application paths", () => {
  it("logs dashboard requests with request correlation and never logs login or session tokens", async () => {
    const world = await createLoggingWorld({
      env: { LOG_LEVEL: "debug" },
    });
    const { rawToken } = await world.managerAuth.createChallenge();

    const verifyResponse = await world.app.inject({
      method: "POST",
      url: "/manager/login/verify",
      payload: new URLSearchParams({ token: rawToken }).toString(),
      headers: { "x-request-id": "req-dashboard-1" },
      remoteAddress: DEFAULT_IP,
    });
    expect(verifyResponse.statusCode).toBe(302);

    const cookieLine = findCookie(verifyResponse, SESSION_COOKIE);
    const rawSessionToken = cookieValue(cookieLine);

    const ordersResponse = await world.app.inject({
      method: "GET",
      url: "/manager/orders",
      headers: {
        "x-request-id": "req-dashboard-2",
        cookie: `${SESSION_COOKIE}=${rawSessionToken}`,
      },
      remoteAddress: DEFAULT_IP,
    });
    expect(ordersResponse.statusCode).toBe(200);

    const parsed = world.parsedLogs();
    const verifyLine = parsed.find((line) => line.requestId === "req-dashboard-1");
    expect(verifyLine).toBeDefined();
    expect(verifyLine.module).toBe("dashboard");
    expect(typeof verifyLine.operation).toBe("string");
    expect(verifyLine.operation.length).toBeGreaterThan(0);
    expect(typeof verifyLine.event).toBe("string");
    expect(verifyLine.event.length).toBeGreaterThan(0);

    const ordersLine = parsed.find((line) => line.requestId === "req-dashboard-2");
    expect(ordersLine).toBeDefined();
    expect(ordersLine.module).toBe("dashboard");

    const mark = world.lines.length;
    const anonymousResponse = await world.app.inject({
      method: "GET",
      url: "/manager/login",
      remoteAddress: DEFAULT_IP,
    });
    expect(anonymousResponse.statusCode).toBe(200);
    expect(world.lines.length).toBeGreaterThan(mark);
    const generatedLines = world
      .parsedLogs()
      .filter((line) => line.requestId !== "req-dashboard-1" && line.requestId !== "req-dashboard-2");
    expect(generatedLines.length).toBeGreaterThan(0);
    for (const line of generatedLines) {
      expect(typeof line.requestId).toBe("string");
      expect(line.requestId.length).toBeGreaterThan(0);
    }

    const serialized = world.serializedLogs();
    expect(serialized).not.toContain(rawToken);
    expect(serialized).not.toContain(rawSessionToken);
    assertNoSensitiveValues(
      serialized,
      [
        SENSITIVE.botToken,
        SENSITIVE.webhookSecret,
        SENSITIVE.databaseUrl,
        SENSITIVE.dbPassword,
        SENSITIVE.phone,
        SENSITIVE.title,
        SENSITIVE.revisionText,
      ],
      expect,
    );
  });

  it("logs payment anomalies from webhook handling with correlation and no raw update or personal data", async () => {
    const world = await createLoggingWorld({
      env: { LOG_LEVEL: "debug" },
    });

    await world.operations.handleUpdate(
      {
        updateId: 77,
        kind: "successful_payment",
        chatId: CUSTOMER_CHAT,
        userId: CUSTOMER_USER,
        currency: "XTR",
        totalAmount: 400,
        invoicePayload: "unknown-invoice-payload-77",
        telegramPaymentChargeId: "tg-charge-77",
        providerPaymentChargeId: "provider-charge-77",
        phone: SENSITIVE.phone,
        title: SENSITIVE.title,
        revisionText: SENSITIVE.revisionText,
        rawUpdate: { marker: SENSITIVE.rawUpdateMarker },
      } as any,
      { requestId: "req-webhook-77" },
    );

    const anomaly = world
      .parsedLogs()
      .find(
        (line) =>
          line.event === "payment_anomaly" &&
          line.requestId === "req-webhook-77",
      );
    expect(anomaly).toBeDefined();
    expect(anomaly.module).toBe("webhook");
    expect(anomaly.operation).toBe("handleUpdate");
    expect(["warn", "error"]).toContain(anomaly.level);
    expect(anomaly.reason).toBe("unknown_invoice_payload");
    expect(typeof anomaly.time).toBe("string");

    assertNoSensitiveValues(
      world.serializedLogs(),
      [
        SENSITIVE.phone,
        SENSITIVE.title,
        SENSITIVE.revisionText,
        SENSITIVE.rawUpdateMarker,
        SENSITIVE.botToken,
        SENSITIVE.webhookSecret,
        SENSITIVE.databaseUrl,
      ],
      expect,
    );
  });

  it("logs job execution and failure with job correlation, error code, and redacted payload content", async () => {
    const world = await createLoggingWorld({
      env: { LOG_LEVEL: "debug" },
    });

    await world.operations.handleJob({
      id: "job-42",
      kind: "telegram.send_message",
      payload: {
        chatId: CUSTOMER_CHAT,
        text: `${SENSITIVE.title} ${SENSITIVE.revisionText} ${SENSITIVE.phone}`,
      },
    });

    const completed = world
      .parsedLogs()
      .find((line) => line.jobId === "job-42");
    expect(completed).toBeDefined();
    expect(completed.module).toBe("jobs");
    expect(completed.operation).toBe("handleJob");
    expect(completed.event).toBe("job_completed");
    expect(["info", "debug"]).toContain(completed.level);

    let caught: unknown;
    try {
      await world.operations.handleJob({
        id: "job-fail-9",
        kind: "revision.deadline_due",
        payload: {
          revisionRequestId: "missing-revision",
          phone: SENSITIVE.phone,
          title: SENSITIVE.title,
        },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeTruthy();

    const failed = world
      .parsedLogs()
      .find((line) => line.jobId === "job-fail-9");
    expect(failed).toBeDefined();
    expect(failed.level).toBe("error");
    expect(failed.module).toBe("jobs");
    expect(failed.operation).toBe("handleJob");
    expect(failed.event).toBe("job_failed");
    expect(failed.errorCode).toBe("REVISION_NOT_FOUND");
    expect(typeof failed.time).toBe("string");

    assertNoSensitiveValues(
      world.serializedLogs(),
      [
        SENSITIVE.title,
        SENSITIVE.revisionText,
        SENSITIVE.phone,
        SENSITIVE.botToken,
        SENSITIVE.webhookSecret,
        SENSITIVE.databaseUrl,
      ],
      expect,
    );
  });
});
