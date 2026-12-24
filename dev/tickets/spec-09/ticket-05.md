---
name: ticket-05
---

# 05: Save an enabled Degree and accept any Major

**What to build:** Let the Customer complete academic intake with a nonmedical Major even when the keyboard is out of date.

**Blocked by:** [Ticket 04](ticket-04.md)

**Status:** ready-for-agent

- [ ] Start red in TypeScript/Vitest through the webhook and dashboard with in-memory fakes. Assert visible results and persisted decisions, not internal calls.
- [ ] Walk each of the five [spec-09 Degrees](../../specs/spec-09.md) through the webhook. After University show `مقطع تحصیلی خود را انتخاب کنید` with enabled labels only in display order. Persist the corresponding stored value.
- [ ] On selection lock the acting conversation and owned Draft, then share-lock the pointer through commit and read its version separately. Fail closed on missing pricing. Reject a now-disabled button with `DEGREE_DISABLED`, refresh choices and retain prior answers. With no choices explain the pause; after reopening resume at Degree. Another Customer cannot acquire a paused selection.
- [ ] Ask `نام رشته تحصیلی خود را وارد کنید` for every Degree, including one paused after saving. Retire Major keyboards and ignore obsolete callbacks without advancing. Accept nonmedical text and continue to `عنوان پروپوزال خود را وارد کنید`; leave name steps to [spec-11](../../specs/spec-11.md).
- [ ] Trim University and Major independently. For each test blank, 1, 200 and 201 Unicode code points including supplementary characters. Invalid input repeats the same prompt without changing prior answers. Valid text survives restart and displays escaped in Customer and Manager Order details.
