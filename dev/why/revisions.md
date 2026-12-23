---
name: revisions.md
---

# Revisions

## Revision support stays optional in Operations scopes and dependencies for earlier harnesses

**Id:** ba47b81f-abc4-4961-b45b-549f0d79cc97
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** `src/app/operations/index.ts` (`OperationsScope.revisions`, `availableRevisions`, `createOperations`, `orderActionsKeyboard`, `showOrderDetail`, `startRevisionIntake`, `loadOwnedRevision`, `handleRevisionIntakeMessage`, `handleJob`); earlier Operations harnesses in `tests/tdd/spec-02-ticket-04-harness.ts`, `tests/tdd/spec-03-ticket-04-harness.ts`, `tests/tdd/spec-03-ticket-05-harness.ts`, `tests/tdd/spec-03-ticket-06-harness.ts`, `tests/tdd/spec-04-ticket-01-harness.ts`, `tests/tdd/spec-04-ticket-02-harness.ts`, and `tests/tdd/spec-04-ticket-04-harness.ts`; `tests/tdd/spec-05-ticket-01-harness.ts`; commits d4a364d and 0bfa237
**Revisit when:** earlier ticket harnesses supply Revisions and a Manager chat id, or OperationsScope and OperationsDependencies stop accepting partial revision wiring

`OperationsScope` carries `revisions?: Revisions`, and `availableRevisions(scope)` treats it as present only when `findActiveForOrder` is a function. Without it, Order detail renders no revision actions or fee status and revision callbacks and intake are refused without side effects, while the rest of Order detail still works. `OperationsDependencies.managerChatId` is also optional; the forward job payload uses `chatId: managerChatId ?? ""`. The new spec-05 harness supplies both, while earlier spec-02, spec-03, and spec-04 harnesses construct scopes and `createOperations` without them.

**Reason:** those earlier harnesses predate the Revisions module, and the existing Operations patterns already keep later-ticket dependencies optional to avoid rewriting earlier ticket tests. The trade-off is that a composition that omits `revisions` silently hides revision actions instead of failing at startup, an adapter exposing only `findActiveForOrder` still breaks other revision operations at runtime, and omitting `managerChatId` schedules forward jobs addressed to an empty chat id.

**Rejected alternative:** require `revisions` on every Operations scope and `managerChatId` on every `createOperations` call and update all earlier harnesses. Rejected because it modifies earlier tickets' tests and seams for a later ticket's dependency.

## Revision .docx forward jobs carry the Telegram reference in the payload and bypass Deliverable release lookup

**Id:** 3b7b96c3-cdc6-427b-a425-77c05b3d05e7
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user story 35 and Implementation Decisions ("Revision Request content and intake"); dev/tickets/spec-05/ticket-01.md; `src/app/operations/index.ts` (`handleRevisionIntakeMessage`, `handleJob`); `src/modules/revisions/index.ts` (`RevisionRequest`); `tests/tdd/spec-05-ticket-01-test-06.ts`; commits d4a364d and 0bfa237
**Revisit when:** Telegram or the scheduler gains a dedicated file-forward job, or customer-submitted revision documents become Deliverable versions

Intake schedules `telegram.send_document` in the submission/edit transaction with dedupe key `revision:<requestId>:docx:<fileUniqueId>`, `runAt` equal to the current Clock instant, `maxAttempts: 8`, `backoffMs: 5000`, and payload `{ revisionRequestId, chatId, fileId, fileName }`. The job handler tests `typeof payload.fileId === "string"` before the Deliverable order/version lookup and calls the Gateway file-reference `sendDocument` directly with the payload's chat, file id, and file name. It never loads the request or Deliverables, never reads package bytes, and never checks customer release.

**Reason:** a revision `.docx` is attached to a Revision Request and has no Deliverable version row; it is forwarded to the Manager as a Telegram file reference because server-side download is forbidden. Carrying the stored reference in the payload keeps the forwarding job independent of customer release rules, while the dedupe key absorbs retries and duplicate receipts for one file unique id and still lets a replacement document with a new unique id enqueue its own forward. A failed send leaves the job pending for scheduler retry instead of changing request or Order state.

**Rejected alternative:** route revision documents through `handleSendDocumentJob` by registering the uploaded file as a Deliverable version or carrying an order/version reference. Rejected because a customer's revision document is not a Deliverable package and registering one would enter the append-only customer version history, resend, and release checks. A separate job kind was also rejected because the specification fixes `telegram.send_document` as the forward job kind.

## A missing first delivered Deliverable makes the Revision fee-required

**Id:** 3ac12cf7-abf1-4f68-acd9-16275dcab9f3
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 21 and 23 and Implementation Decisions ("Revision Window and entitlement"); `src/modules/revisions/index.ts` (`feeRequiredAt`); `tests/tdd/spec-05-ticket-01-test-04.ts`; commits d4a364d and 0bfa237
**Revisit when:** a Delivered Order can exist without a released Deliverable, or fee eligibility stops deriving its window from the first delivered time

When `deliverables.firstDeliveredAt(orderId)` returns `null`, `feeRequiredAt` grants no free revision and submission stores `feeRequired: true`.

**Reason:** the Revision Window has no start or end without a first released Deliverable, so being inside the window cannot be established. The free path is the exception and requires positive evidence of being at or before the window end with an unspent entitlement; requiring the fee fails closed instead of granting a free revision from unknown timing, while still letting a Delivered Order accept the request.

**Rejected alternative:** throw an invariant error or treat the missing anchor as inside the window and free. Rejected because submission is allowed whenever the Order is Delivered, so throwing would block a valid request, and treating it as free would grant an entitlement with no recorded window evidence.
