---
name: ticket-05
---

# 05: Package delivery job and Customer file resend

What to build: A `telegram.send_document` job handler loads the stored Deliverable version metadata and sends the package using the Telegram Gateway `sendDocument` file-reference variant with the stored file id to the Customer's Telegram chat, without reading package bytes from disk or storing them on the VPS. Delivery jobs are identified by dedupe key `deliver:<orderId>:<version>`, retry up to eight attempts with the shared exponential backoff from five seconds capped at one hour, honor Telegram 429 retry-after, are at-least-once, and are marked done only after Telegram success; permanent failure remains a visible failed job with its last error. The Customer's `سفارش‌های من` shows a `دریافت فایل‌ها` action for a Delivered Order with a released Deliverable, which enqueues the same delivery for the current released version; the action is refused with a Persian explanation (including `PAYMENT_REQUIRED` copy when payment has not been settled) and no side effects when the Order is still Awaiting Final Payment or no released version exists. An unreleased Deliverable version is never sent, and stale actions receive a Persian explanation.

**Blocked by:** Ticket 04 (Idempotent Final Payment settlement and atomic Deliverable release)

**Status:** ready-for-agent

- [ ] The `telegram.send_document` handler sends the stored Deliverable reference to the Customer's chat via Telegram Gateway `sendDocument` by file id, reads no file bytes from the VPS, and uses dedupe key `deliver:<orderId>:<version>`.
- [ ] Delivery retries up to eight attempts with exponential backoff from five seconds capped at one hour, honors Telegram 429 retry-after, is at-least-once, marks the job done only after success, and leaves permanent failures as failed jobs with `last_error`.
- [ ] `دریافت فایل‌ها` in `سفارش‌های من` for a Delivered Order enqueues delivery of the current released Deliverable version and is idempotent under dedupe.
- [ ] `دریافت فایل‌ها` refuses with Persian copy and no side effects when the Order still awaits payment or has no released version, and an unreleased Deliverable is never sent.
- [ ] Stale delivery or resend actions in the wrong Order state receive a Persian explanation without state or job changes.
- [ ] Tests with fakes cover delivery by stored reference, retry/backoff/rate-limit behavior through the scheduler seam, mark-done-only-on-success, at-least-once behavior, resend of the current released version, and refusal paths.
