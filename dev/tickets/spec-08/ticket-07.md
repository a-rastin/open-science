---
name: ticket-07
---

# 07: Freeze the Revision Fee when payment first becomes necessary

**What to build:** A Customer sees a fee only when a Revision Request becomes chargeable. A blocked Manager confirmation leaves the Customer able to pay that exact amount.

**Blocked by:** [Ticket 02](ticket-02.md), [Ticket 04](ticket-04.md)

**Status:** ready-for-agent

- [ ] While eligible, submission leaves `fee_required` false and amount and version null. Neither edits nor time passing assess a fee. At exactly 30 × 24 hours from first release an unspent Free Revision Entitlement still qualifies. Only free confirmation spends it, without reading Pricing.
- [ ] At chargeable submission or first chargeable confirmation, lock the applicable conversation, Order and Revision Request in that order. At READ COMMITTED take `FOR SHARE` on the pointer, read the returned version separately and hold through commit. Freeze `fee_required`, amount and version together independently of the Order quote. A missing pointer blocks only new assessment with `PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`).
- [ ] Commit `invoice.ensure` for the request with assessment. Show the frozen fee and Customer payment action using Ticket 04’s post-commit mechanism. Reuse the winning invoice on retry; suppress obsolete sends after withdrawal or settlement.
- [ ] Require an applied, unrefunded Payment for this request and frozen amount on the paid path. If absent commit any new assessment and work, returning `REVISION_FEE_UNPAID` (`هزینهٔ بازنگری هنوز پرداخت نشده است.`). Keep Submitted and Delivered without entitlement spend or turnaround. Successful confirmation starts four days and moves the Order to In Revision.
- [ ] Begin with failing TypeScript/Vitest webhook, dashboard and fake-runner tests using a deterministic Clock. Assess 125 on each path, including just beyond the window. Publish 135; preserve 125 through text/file edits, blocked confirmation, restart, lost link, refund and repayment even without a pointer. A new chargeable request after withdrawal or fulfilment uses 135.
