import { describe, expect, it } from "vitest";
import {
  SENSITIVE,
  assertNoSensitiveValues,
  createCapturingLogger,
} from "./spec-07-ticket-02-harness";

const ALL_SENSITIVE_VALUES = [
  SENSITIVE.botToken,
  SENSITIVE.webhookSecret,
  SENSITIVE.databaseUrl,
  SENSITIVE.dbPassword,
  SENSITIVE.dbUser,
  SENSITIVE.phone,
  SENSITIVE.phoneDigits,
  SENSITIVE.title,
  SENSITIVE.revisionText,
  SENSITIVE.rawUpdateMarker,
  SENSITIVE.sessionToken,
  SENSITIVE.loginToken,
];

describe("spec-07-ticket-02 shared redaction rule", () => {
  it("redacts secrets, credentials, phone numbers, and tokens from messages and metadata", async () => {
    const capture = await createCapturingLogger();

    capture.logger.error("platform_send_failed", {
      module: "platform",
      operation: "send_message",
      requestId: "req-redact-1",
      message:
        `failed for ${SENSITIVE.phone} at ${SENSITIVE.databaseUrl} ` +
        `token=${SENSITIVE.loginToken} bot=${SENSITIVE.botToken} ` +
        `secret=${SENSITIVE.webhookSecret} session=${SENSITIVE.sessionToken}`,
      phone: SENSITIVE.phone,
      phoneNumber: SENSITIVE.phone,
      title: SENSITIVE.title,
      orderTitle: SENSITIVE.title,
      revisionText: SENSITIVE.revisionText,
      revisionRequestText: SENSITIVE.revisionText,
      databaseUrl: SENSITIVE.databaseUrl,
      password: SENSITIVE.dbPassword,
      username: SENSITIVE.dbUser,
      sessionToken: SENSITIVE.sessionToken,
      authToken: SENSITIVE.sessionToken,
      token: SENSITIVE.loginToken,
      cookie: `os_manager_session=${SENSITIVE.sessionToken}`,
      headers: {
        authorization: `Bearer ${SENSITIVE.sessionToken}`,
        "x-telegram-bot-api-secret-token": SENSITIVE.webhookSecret,
      },
    });

    const [record] = capture.parsed();
    expect(record).toMatchObject({
      event: "platform_send_failed",
      module: "platform",
      operation: "send_message",
      requestId: "req-redact-1",
    });
    expect(typeof record.message).toBe("string");
    expect(typeof record.time).toBe("string");
    expect(typeof record.level).toBe("string");
    assertNoSensitiveValues(capture.serialized(), ALL_SENSITIVE_VALUES, expect);
  });

  it("redacts sensitive values recursively in nested metadata and arrays", async () => {
    const capture = await createCapturingLogger();

    capture.logger.info("webhook_context", {
      module: "webhook",
      operation: "handleUpdate",
      requestId: "req-nested-1",
      request: {
        headers: {
          authorization: `Bearer ${SENSITIVE.sessionToken}`,
          "x-telegram-bot-api-secret-token": SENSITIVE.webhookSecret,
        },
        query: {
          token: SENSITIVE.loginToken,
        },
      },
      customer: {
        phone: SENSITIVE.phone,
        title: SENSITIVE.title,
        revisions: [
          {
            revisionText: SENSITIVE.revisionText,
            nested: { phone: SENSITIVE.phone },
          },
        ],
      },
      tags: [`call ${SENSITIVE.phone}`, `token ${SENSITIVE.loginToken}`],
    });

    const [record] = capture.parsed();
    expect(record).toMatchObject({
      event: "webhook_context",
      module: "webhook",
      operation: "handleUpdate",
      requestId: "req-nested-1",
    });
    assertNoSensitiveValues(capture.serialized(), ALL_SENSITIVE_VALUES, expect);
  });

  it("redacts raw Telegram update bodies, titles, and revision text while keeping diagnostic context", async () => {
    const capture = await createCapturingLogger();

    capture.logger.warn("webhook_update_rejected", {
      module: "webhook",
      operation: "handleUpdate",
      requestId: "req-raw-1",
      rawUpdate: {
        update_id: 55,
        message: {
          text: SENSITIVE.revisionText,
          caption: SENSITIVE.title,
          contact: { phone_number: SENSITIVE.phone },
          marker: SENSITIVE.rawUpdateMarker,
        },
      },
      update: {
        update_id: 56,
        message: { marker: SENSITIVE.rawUpdateMarker },
      },
      body: {
        update_id: 57,
        marker: SENSITIVE.rawUpdateMarker,
      },
      title: SENSITIVE.title,
      revision: {
        text: SENSITIVE.revisionText,
      },
    });

    const [record] = capture.parsed();
    expect(record).toMatchObject({
      event: "webhook_update_rejected",
      module: "webhook",
      operation: "handleUpdate",
      requestId: "req-raw-1",
    });
    assertNoSensitiveValues(
      capture.serialized(),
      [
        SENSITIVE.rawUpdateMarker,
        SENSITIVE.revisionText,
        SENSITIVE.title,
        SENSITIVE.phone,
      ],
      expect,
    );
  });
});
