---
name: ordering.md
---

# Ordering

## Quote is frozen on the Order once intake is complete

**Id:** 6ef0e293-5c49-41a1-a158-30926b014352
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 17 and Implementation Decisions ("Pricing policy", "Order persistence"); dev/system-design.md §5 Information ownership; `src/modules/ordering/index.ts`
**Revisit when:** Pricing stops being code constants, or Orders gains an explicit re-quote operation

`Orders.updateDraft` calls `Pricing.quote` only for a Draft whose Degree, Major, Title, and
Rush choice are all present, and copies the three amounts onto the Order as `totalStars`,
`depositStars`, and `finalPaymentStars`. Nothing re-derives the quote when it is displayed,
invoiced, or settled: the bot renders the stored fields and Payments compares against them.

**Reason:** the quote is the amount the Customer agreed to. Deriving it at read time would let a
later change to the Pricing constants silently re-price an Order that is already being paid — the
Deposit invoice and the later Final Payment could disagree, and the Customer would be shown an
amount they never agreed to.

**Rejected alternative:** keep only Degree and Rush on the Order and compute the quote wherever it
is needed (display, invoice, pre-checkout, settlement). Rejected because every caller would then
need Pricing and would silently follow price changes, turning the single owner into "whoever
asks", and the two payment halves could no longer be guaranteed to match.

## Every quote total must be even

**Id:** 347d1731-ba10-4727-ade2-b61bc52dfcf6
**Type:** constraint
**Status:** active
**Evidence:** inferred
**Source:** dev/user-requirements.md items 6–8; dev/specs/spec-02.md "Pricing policy" and "Order persistence"; `src/modules/ordering/index.ts` (`createPricing`, `validateDraft`)
**Revisit when:** a base price, the Rush surcharge, or the equal-halves rule changes

`Pricing.quote` returns `totalStars / 2` for both halves with no rounding, and the Order
persistence invariant requires Deposit and Final Payment to be equal positive whole Stars summing
to the total. Version 1's constants — base 800 and 1000, Rush surcharge 150 — are all even, so
every reachable total (800, 950, 1000, 1150) is even and both halves are whole.

**Reason:** halving is exact only for even totals. The constants were chosen for their prices, not
for that property, so nothing in the code states or enforces the dependency.

**Consequence:** an odd base price or an odd surcharge yields fractional Stars and breaks the
persistence invariant at the first complete Draft, with no error pointing at the price constant.
Change prices in pairs, or add an explicit rounding rule and update the invariant with it.
