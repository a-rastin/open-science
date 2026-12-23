---
name: ticket-03
---

# 03: Dashboard Orders list with filters and Order detail page

What to build: The session-protected dashboard at `/manager/orders` lists Orders with each Order's Persian state label, Deadline rendered in the Jalali calendar in `Asia/Tehran` with Persian digits, an overdue marker, and a payment summary drawn from Payments. Filters select Orders awaiting acceptance, active Orders (per the glossary: Draft, Awaiting Acceptance, In Progress, Awaiting Final Payment), delivered Orders, and cancelled Orders. Selecting an Order opens `/manager/orders/:orderId`, showing Customer phone, University, Degree Persian label, Major Persian label, Title, Rush choice, quote total/Deposit/Final Payment in Persian digits, state, dates, Deadline, and Deposit Payment facts. The dashboard reads through the Orders and Payments interfaces (adding only the manager-facing list/detail queries needed), holds no business rules, and never writes module tables directly. Unknown Order ids render a Persian not-found page without exposing other data. Customer-provided values are HTML escaped in list and detail, and the overdue marker is shown when an Order is In Progress or Awaiting Final Payment and the current Clock is past its Deadline, or when a missed-Deadline marker is recorded.

**Blocked by:** Ticket 02 (Verify login link, dashboard session cookie, CSRF protection, and logout)

**Status:** ready-for-agent

- `/manager/orders` requires a valid Manager session and lists Orders with Persian state labels, Jalali/Asia/Tehran Deadline, overdue marker, and payment summary.
- The awaiting-acceptance, active, delivered, and cancelled filters return exactly the corresponding Orders, with active following the glossary Active Order states (Draft, Awaiting Acceptance, In Progress, Awaiting Final Payment).
- The Order detail page shows Customer phone, University, Degree and Major Persian labels, Title, Rush choice, quote total/Deposit/Final Payment in Persian digits, state, dates, Deadline, and Deposit Payment facts for any Order state; missing Order ids render a Persian not-found page without leaking other data.
- The overdue marker appears for In Progress and Awaiting Final Payment Orders when Clock now is past Deadline or a missed-Deadline marker exists, and never for Delivered, In Revision, or Cancelled Orders from current-time derivation.
- Customer-provided values are HTML escaped in the Orders list and detail pages; the dashboard obtains data only through module interfaces and performs no direct table writes.
- Tests cover list, filters, detail content, Persian labels and digits, escaping, missing Orders, and overdue derivation through the HTTP injection seam and module interfaces with fakes.
