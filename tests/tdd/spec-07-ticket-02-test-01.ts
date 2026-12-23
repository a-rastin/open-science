import { describe, expect, it } from "vitest";
import {
  FIXED_NOW,
  SENSITIVE,
  assertNoSensitiveValues,
  createCapturingLogger,
} from "./spec-07-ticket-02-harness";

describe("spec-07-ticket-02 structured JSON logger", () => {
  it("emits one parseable JSON object per event with time, level, event, module, operation, and request or job correlation", async () => {
    const capture = await createCapturingLogger({
      clock: { now: () => FIXED_NOW },
    });

    capture.logger.info("request_completed", {
      module: "dashboard",
      operation: "GET /manager/login",
      requestId: "req-123",
      statusCode: 200,
    });
    capture.logger.warn("job_retry", {
      module: "jobs",
      operation: "handleJob",
      jobId: "job-7",
      attempt: 2,
    });

    expect(capture.lines).toHaveLength(2);
    for (const line of capture.lines) {
      expect(line.trim()).not.toBe("");
      expect(line).not.toContain("\n");
      expect(() => JSON.parse(line)).not.toThrow();
    }

    const [request, job] = capture.lines.map((line) => JSON.parse(line));
    expect(request).toMatchObject({
      time: FIXED_NOW.toISOString(),
      level: "info",
      event: "request_completed",
      module: "dashboard",
      operation: "GET /manager/login",
      requestId: "req-123",
      statusCode: 200,
    });
    expect(job).toMatchObject({
      time: FIXED_NOW.toISOString(),
      level: "warn",
      event: "job_retry",
      module: "jobs",
      operation: "handleJob",
      jobId: "job-7",
      attempt: 2,
    });
  });

  it("honors LOG_LEVEL by suppressing lower-priority events", async () => {
    const capture = await createCapturingLogger({
      env: { LOG_LEVEL: "warn" },
    });

    capture.logger.debug("debug_event", { module: "test", operation: "op" });
    capture.logger.info("info_event", { module: "test", operation: "op" });
    capture.logger.warn("warn_event", { module: "test", operation: "op" });
    capture.logger.error("error_event", { module: "test", operation: "op" });

    const parsed = capture.parsed();
    expect(parsed.map((line) => line.event)).toEqual([
      "warn_event",
      "error_event",
    ]);
    expect(parsed.map((line) => line.level)).toEqual(["warn", "error"]);
  });

  it("suppresses all output when LOG_LEVEL is silent", async () => {
    const capture = await createCapturingLogger({
      env: { LOG_LEVEL: "silent" },
    });

    capture.logger.debug("debug_event", { module: "test", operation: "op" });
    capture.logger.info("info_event", { module: "test", operation: "op" });
    capture.logger.warn("warn_event", { module: "test", operation: "op" });
    capture.logger.error("error_event", { module: "test", operation: "op" });

    expect(capture.lines).toHaveLength(0);
  });

  it("retains operation context and error code while redacting sensitive error text", async () => {
    const capture = await createCapturingLogger();
    const error = Object.assign(
      new Error(
        `cleanup failed for ${SENSITIVE.databaseUrl} phone ${SENSITIVE.phone}`,
      ),
      { code: "DB_FAILURE" },
    );

    capture.logger.error("cleanup_failed", {
      module: "maintenance",
      operation: "cleanup",
      jobId: "maintenance:2026-06-20",
      error,
    });

    const [record] = capture.parsed();
    expect(record).toMatchObject({
      level: "error",
      event: "cleanup_failed",
      module: "maintenance",
      operation: "cleanup",
      jobId: "maintenance:2026-06-20",
      errorCode: "DB_FAILURE",
    });
    expect(typeof record.time).toBe("string");
    expect(Number.isNaN(Date.parse(record.time))).toBe(false);

    assertNoSensitiveValues(
      capture.serialized(),
      [
        SENSITIVE.databaseUrl,
        SENSITIVE.dbPassword,
        SENSITIVE.dbUser,
        SENSITIVE.phone,
      ],
      expect,
    );
  });

  it("emits maintenance cleanup diagnostics with correlation and redacted values", async () => {
    const capture = await createCapturingLogger();

    capture.logger.warn("maintenance_cleanup_failed", {
      module: "maintenance",
      operation: "maintenance.cleanup",
      jobId: "maintenance:2026-06-20",
      errorCode: "CLEANUP_FAILED",
      phone: SENSITIVE.phone,
      title: SENSITIVE.title,
      revisionText: SENSITIVE.revisionText,
    });

    const [record] = capture.parsed();
    expect(record).toMatchObject({
      event: "maintenance_cleanup_failed",
      module: "maintenance",
      operation: "maintenance.cleanup",
      jobId: "maintenance:2026-06-20",
      errorCode: "CLEANUP_FAILED",
    });
    assertNoSensitiveValues(
      capture.serialized(),
      [SENSITIVE.phone, SENSITIVE.title, SENSITIVE.revisionText],
      expect,
    );
  });
});
