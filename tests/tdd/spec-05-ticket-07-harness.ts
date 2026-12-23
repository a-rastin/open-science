import {
  CONFIRM_TIME,
  NOW,
  READY_TIME,
  TURNAROUND_MS,
  confirmRevision,
  createDashboardWorld,
  createDeliveredWorld,
  deadlineJobsFor,
  getRevisionsPage,
  getWithSession,
  loggedInWorld,
  makeRevisionWithStatus,
  makeStateOrder,
  reloadRequest,
  seedRevision,
  submitRevision,
} from "./spec-05-ticket-05-harness";

export {
  CONFIRM_TIME,
  NOW,
  READY_TIME,
  TURNAROUND_MS,
  confirmRevision,
  createDashboardWorld,
  createDeliveredWorld,
  deadlineJobsFor,
  getRevisionsPage,
  getWithSession,
  loggedInWorld,
  makeRevisionWithStatus,
  makeStateOrder,
  reloadRequest,
  seedRevision,
  submitRevision,
};

export const ONE_MINUTE_MS = 60_000;
export const REVISION_DEADLINE = new Date(
  CONFIRM_TIME.getTime() + TURNAROUND_MS,
);
export const BEFORE_REVISION_DEADLINE = new Date(
  REVISION_DEADLINE.getTime() - 1,
);
export const AFTER_REVISION_DEADLINE = new Date(
  REVISION_DEADLINE.getTime() + 1,
);

export function revisionDeadlineJob(requestId: string) {
  return {
    kind: "revision.deadline_due",
    dedupeKey: `revision:${requestId}:deadline`,
    runAt: REVISION_DEADLINE,
    payload: { revisionRequestId: requestId },
    maxAttempts: 5,
    backoffMs: ONE_MINUTE_MS,
  };
}

export async function runRevisionDeadlineJob(
  world: ReturnType<typeof createDashboardWorld>,
  requestId: string,
) {
  const handler = (world.operations as any).handleJob;
  if (typeof handler !== "function") {
    throw new Error("Operations.handleJob is not implemented");
  }
  const scheduled = deadlineJobsFor(world, requestId)[0];
  await handler.call(world.operations, scheduled ?? revisionDeadlineJob(requestId));
}

export async function runDueRevisionJobs(
  world: ReturnType<typeof createDashboardWorld>,
  now: Date = world.clock.now(),
): Promise<number> {
  const handler = (world.operations as any).handleJob;
  if (typeof handler !== "function") {
    throw new Error("Operations.handleJob is not implemented");
  }
  return world.scheduler.runDue(now, async (job: any) => {
    if (job.kind !== "revision.deadline_due") {
      throw new Error(`unexpected job kind: ${job.kind}`);
    }
    await handler.call(world.operations, job);
  });
}

export function failRevisionWrites(
  world: ReturnType<typeof createDashboardWorld>,
  times: number,
) {
  let remaining = times;
  const maybeFail = () => {
    if (remaining <= 0) return;
    remaining -= 1;
    throw new Error("simulated revision deadline marker write failure");
  };
  for (const name of ["update", "updateIfStatus"] as const) {
    const original = world.revisionsRepository[name].bind(
      world.revisionsRepository,
    );
    (world.revisionsRepository as any)[name] = async (...args: any[]) => {
      maybeFail();
      return original(...args);
    };
  }
}

export function sideEffectSnapshot(world: ReturnType<typeof createDashboardWorld>) {
  return {
    orders: world.ordersRepository.snapshot(),
    payments: world.paymentsRepository.snapshot(),
    deliverables: world.deliverablesRepository.snapshot(),
    scheduler: world.scheduler.snapshot(),
    conversations: world.conversations.snapshot(),
    entitlements: world.revisionsRepository.allEntitlements(),
    gatewayMessages: structuredClone(world.gateway.messages),
    gatewayDocuments: structuredClone((world.gateway as any).documents ?? []),
    gatewayRefunds: structuredClone((world.gateway as any).refundCalls ?? []),
    gatewayUploads: structuredClone((world.gateway as any).uploadCalls ?? []),
    gatewayDeletedMessages: structuredClone(
      (world.gateway as any).deletedMessages ?? [],
    ),
  };
}

export async function createConfirmedRevisionWorld(
  id: string,
  options: {
    initialNow?: Date;
    requestStatus?: "submitted" | "confirmed" | "fulfilled" | "withdrawn";
    orderState?: string;
    orderOverrides?: Record<string, any>;
    requestOverrides?: Record<string, any>;
  } = {},
) {
  const status = options.requestStatus ?? "confirmed";
  const order = makeStateOrder(options.orderState ?? "in_revision", {
    id,
    readyAt: READY_TIME,
    title: `سفارش بازنگری ${id}`,
    deadlineAt: new Date("2026-12-31T09:00:00.000Z"),
    deadlineMissedAt: null,
    ...(options.orderOverrides ?? {}),
  });
  const world = createDashboardWorld({
    initialNow: options.initialNow ?? CONFIRM_TIME,
    orders: [order],
  });
  const request = makeRevisionWithStatus(order.id, status, {
    id: `revision-${id}`,
    contentText: "متن درخواست بازنگری",
    feeRequired: false,
    chargeKind: status === "submitted" ? null : "free",
    confirmedAt:
      status === "submitted" || status === "withdrawn" ? null : CONFIRM_TIME,
    turnaroundDeadlineAt:
      status === "submitted" || status === "withdrawn"
        ? null
        : REVISION_DEADLINE,
    createdAt: CONFIRM_TIME,
    updatedAt: CONFIRM_TIME,
    ...(options.requestOverrides ?? {}),
  });
  seedRevision(world, request);
  return { world, order, request };
}

export const OVERDUE_MARKER = /مهلت[\s\S]{0,60}گذشته/;

export async function renderRevisionDashboard(
  world: ReturnType<typeof createDashboardWorld>,
  rawSessionToken: string,
  orderId: string,
) {
  const queue = await getRevisionsPage(world, rawSessionToken);
  const detail = await getWithSession(
    world.app,
    `/manager/orders/${encodeURIComponent(orderId)}`,
    rawSessionToken,
  );
  expectStatusOk(queue, "queue");
  expectStatusOk(detail, "detail");
  return { queue, detail };
}

function expectStatusOk(response: any, label: string) {
  if (response.statusCode !== 200) {
    throw new Error(
      `expected ${label} page to return 200, got ${response.statusCode}`,
    );
  }
}
