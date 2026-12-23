---
name: ticket-02
---

# 02: Explicit Manager refund action through Telegram Stars with atomic same-row recording

What to build: Telegram Gateway exposes `refundStarPayment` taking the Payment's Telegram user id and Telegram payment charge id, with a bounded timeout, typed error carrying error code and retryability, and a fake adapter that records calls and returns queued success or errors; the bot token remains only in the request URL and is redacted from logs. Payments owns a refund operation allowed only on a Payment with no refunded timestamp. It invokes the Gateway refund for the Payment's Telegram user id and payment charge id with full-amount Telegram semantics and no partial-amount input; only after Telegram accepts does it set `refunded_at` on that same Payment row, never creating a separate refund record. A failed Telegram call records nothing and returns a typed error mapped to Persian copy. The operation is serialized and state-guarded so concurrent or double-clicked attempts result in at most one Telegram refund call and one refunded marker, and an already-refunded Payment is rejected. The Manager Order detail page shows the refund action only for unrefunded Payments; it is a session- and CSRF-protected form POST to `/manager/payments/:paymentId/refund`. On success the response is 303 redirect-after-post to the Order detail page with a Persian flash so refreshing does not repeat the refund; on guard failure or Telegram failure it re-renders with a Persian reason and no state change. Unauthenticated requests are refused and forged CSRF tokens change nothing. Refunding changes no Order or Revision lifecycle state: refunding a Deposit after Awaiting Acceptance leaves the Order there, refunding a delivered Order's Final Payment leaves it Delivered, and a paid Revision Fee on a Withdrawn request remains refundable.

**Blocked by:** Ticket 01 (Payment read model, anomaly visibility, and Manager Payment surfaces)

**Status:** ready-for-agent

- [ ] Telegram Gateway provides `refundStarPayment` using Telegram user id and payment charge id, bounded timeout, typed retryability/error code, redacted bot token, and a recording fake with queued success/errors.
- [ ] Payments refund is allowed only when `refunded_at` is empty, records the timestamp on the same Payment row only after Telegram accepts, rejects already-refunded Payments, and creates no separate refund entity.
- [ ] A failed Telegram refund records nothing and surfaces a typed error mapped to Persian copy; concurrent or double-clicked attempts issue at most one Telegram refund and record one refunded marker.
- [ ] The dashboard renders the refund control only for unrefunded Payments and accepts `POST /manager/payments/:paymentId/refund` only with a valid Manager session and CSRF token; unauthenticated and forged-CSRF requests change nothing.
- [ ] Successful refund responds 303 redirect-after-post with a Persian flash; rejected or failed refunds re-render a Persian error with no state change.
- [ ] Refunding changes no Order or Revision state, leaves Deposit after Awaiting Acceptance and delivered Final Payment orders unchanged, and allows refunding a paid Revision Fee on a Withdrawn request.
- [ ] Tests with fakes cover Gateway refund call arguments and typed errors, successful same-row timestamp, already-refunded rejection, failed call recording nothing, concurrency/double-click guard, dashboard button presence, session/CSRF protection, redirect/flash, Persian failure rendering, and unchanged lifecycle states.
