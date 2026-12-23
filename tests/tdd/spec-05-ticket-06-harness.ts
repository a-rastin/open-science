import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DAY_MS,
  LATER,
  MANAGER_CHAT_ID,
  NOW,
  PACKAGE_FILE_NAME,
  READY_TIME,
  bindOrderCustomer,
  makeDeliverableVersion,
  makeRevisionRequest,
  makeStateOrder,
  seedDeliverable,
  seedRevision,
} from "./spec-05-ticket-01-harness";
import {
  createWorld as createBaseWorld,
  type WorldOptions,
} from "./spec-05-ticket-02-harness";
import { makeRef } from "./spec-04-ticket-02-harness";
import {
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  SESSION_COOKIE,
  VALID_ENV,
  loginViaHttp,
} from "./spec-03-ticket-02-harness";
import {
  MAX_PACKAGE_BYTES,
  buildZip,
  cleanupCreatedTempDirs,
  makeTempDir,
  postUpload,
  tempEntries,
  validPackageEntries,
} from "./spec-04-ticket-01-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  DAY_MS,
  LATER,
  MANAGER_CHAT_ID,
  MAX_PACKAGE_BYTES,
  NOW,
  PACKAGE_FILE_NAME,
  READY_TIME,
  SESSION_COOKIE,
  bindOrderCustomer,
  buildZip,
  cleanupCreatedTempDirs,
  makeDeliverableVersion,
  makeRef,
  makeRevisionRequest,
  makeStateOrder,
  postUpload,
  seedDeliverable,
  seedRevision,
  tempEntries,
  validPackageEntries,
};

export const CONFIRMED_AT = new Date("2026-06-14T12:00:00.000Z");
export const TURNAROUND_MS = 4 * 24 * 60 * 60 * 1000;
export const DELIVERY_CHAT_ID = "-100900002";
export const FLASH_COOKIE = "os_manager_flash";

export function createWorld(options: WorldOptions = {}) {
  const base = createBaseWorld(options);
  const tempDir = makeTempDir();
  const config = parseConfig({
    ...VALID_ENV,
    TELEGRAM_DELIVERY_CHAT_ID: DELIVERY_CHAT_ID,
    TEMP_DIR: tempDir,
  });
  const managerAuthRepository = new FakeManagerAuthRepository();
  const oneTimeCodeSource = new FakeOneTimeCodeSource([]);
  const managerAuth = createManagerAuthentication({
    repository: managerAuthRepository,
    clock: base.clock,
    idSource: base.idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const app = createServer({
    config,
    managerAuth,
    gateway: base.gateway,
    clock: base.clock,
    orders: base.orders,
    payments: base.payments,
    deliverables: base.deliverables,
    revisions: base.revisions,
    operations: base.operations,
  } as any);
  return {
    ...base,
    app,
    config,
    tempDir,
    managerAuth,
    managerAuthRepository,
    repository: managerAuthRepository,
    oneTimeCodeSource,
  };
}

export type Ticket06World = ReturnType<typeof createWorld>;

export async function loggedInWorld(options: WorldOptions = {}) {
  const world = createWorld(options);
  const login = await loginViaHttp(world as any);
  return { world, login };
}

export function makeConfirmedRevision(
  orderId: string,
  overrides: Record<string, any> = {},
) {
  const confirmedAt = overrides.confirmedAt ?? CONFIRMED_AT;
  return makeRevisionRequest(orderId, {
    id: `revision-${orderId}`,
    status: "confirmed",
    contentText: "متن درخواست بازنگری",
    feeRequired: false,
    chargeKind: "free",
    confirmedAt,
    turnaroundDeadlineAt:
      overrides.turnaroundDeadlineAt ??
      new Date(new Date(confirmedAt).getTime() + TURNAROUND_MS),
    createdAt: confirmedAt,
    updatedAt: confirmedAt,
    ...overrides,
  });
}

export async function createInRevisionWorld(
  id: string,
  options: {
    initialNow?: Date;
    orderOverrides?: Record<string, any>;
    requestOverrides?: Record<string, any>;
    versionOverrides?: Record<string, any>;
    withRequest?: boolean;
    withOriginal?: boolean;
  } = {},
) {
  const order = makeStateOrder("in_revision", {
    id,
    readyAt: READY_TIME,
    title: `سفارش بازنگری ${id}`,
    ...(options.orderOverrides ?? {}),
  });
  const world = createWorld({
    initialNow: options.initialNow ?? NOW,
    orders: [order],
  });
  let original: any = null;
  if (options.withOriginal !== false) {
    original = await seedDeliverable(world, order.id, 1, {
      id: `${id}-v1`,
      telegramMessageId: 101,
      telegramFileId: `${id}-v1-file`,
      telegramFileUniqueId: `${id}-v1-unique`,
      fileSizeBytes: 1111,
      uploadedAt: READY_TIME,
      deliveredAt: READY_TIME,
      ...(options.versionOverrides ?? {}),
    });
  }
  bindOrderCustomer(world, order);
  let request: any = null;
  if (options.withRequest !== false) {
    request = makeConfirmedRevision(order.id, {
      id: `revision-${id}`,
      ...(options.requestOverrides ?? {}),
    });
    seedRevision(world, request);
  }
  return { world, order, request, original };
}

export async function uploadOrderDeliverable(
  world: Ticket06World,
  orderId: string,
  ref: any = makeRef(),
) {
  const upload = (world.operations as any)?.uploadDeliverable;
  if (typeof upload !== "function") {
    throw new Error("Operations.uploadDeliverable is not implemented");
  }
  return upload.call(world.operations, orderId, ref);
}

export function deliveryJobsFor(
  world: Ticket06World,
  orderId: string,
  version: number,
) {
  return world.scheduler.jobs.filter(
    (job: any) => job.dedupeKey === `deliver:${orderId}:${version}`,
  );
}

export function stateSnapshot(world: Ticket06World) {
  return {
    orders: world.ordersRepository.snapshot(),
    payments: world.paymentsRepository.snapshot(),
    deliverables: world.deliverablesRepository.snapshot(),
    revisions: world.revisionsRepository.snapshot(),
    scheduler: world.scheduler.snapshot(),
    conversations: world.conversations.snapshot(),
  };
}

export async function expectDomainCode(
  promise: Promise<unknown>,
  expected: string | string[],
) {
  const allowed = Array.isArray(expected) ? expected : [expected];
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  if (!caught) {
    throw new Error(`expected rejection with code ${allowed.join(" or ")}`);
  }
  const error = caught as Error & { code?: string };
  if (!error.code || !allowed.includes(error.code)) {
    throw new Error(
      `expected code ${allowed.join(" or ")}, got ${error.code}: ${error.message}`,
    );
  }
  if (!/[\u0600-\u06FF]/.test(error.message)) {
    throw new Error(`expected Persian error message, got: ${error.message}`);
  }
  return error;
}
