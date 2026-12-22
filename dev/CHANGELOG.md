---
name: CHANGELOG.md
---

# CHANGELOG

## Unreleased

### Added

- Shop entry `فروشگاه` offering the single version 1 Service `نگارش پروپوزال`, with the Proposal
  Writing declaration and `decl:accept` callback that creates the Draft Order only after acceptance.
- Draft intake for University, Degree, Major, Title, and the explicit Rush choice, with the exact
  Persian prompts, Degree-dependent Major buttons, stored catalogue codes, and `INVALID_INPUT`
  validation (University at most 200 characters, Title at most 500 characters).
- Pricing as the single owner of the quote: 800 Stars for `دکتری حرفه‌ای`, 1000 Stars for
  `دکتری تخصصی بالینی`, a 150 Star Rush surcharge, and equal whole-Star Deposit and Final Payment.
  The quote freezes on the Draft once Degree, Major, Title, and Rush are present and is displayed in
  Persian digits.
- Partial intake values stored on the Draft Order so a restart resumes at the first missing field,
  with conversation state holding only the step and draft reference.
- Active Order slot enforcement for Draft, Awaiting Acceptance, In Progress, and Awaiting Final
  Payment Orders, leaving Delivered, In Revision, and Cancelled free.
