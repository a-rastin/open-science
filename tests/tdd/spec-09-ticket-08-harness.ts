import {
  makeLegacyVersion,
  makeMigratedExpandedVersion,
} from "./spec-09-ticket-01-harness";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  MAJOR_PROMPT,
  OTHER_CUSTOMER_CHAT,
  OTHER_CUSTOMER_PHONE,
  OTHER_CUSTOMER_USER,
  RUSH_PROMPT_TEXT,
  TITLE_PROMPT,
  bindCustomer,
  bindOtherCustomer,
  collectButtons,
  combinedText,
  completeDraft,
  findButtonData,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket06World,
  makeDraft,
  makeQuotedDraft,
  messagesSince,
  persianDigits,
  publishPricesViaDashboard,
  restartOperations,
  resumeOrderAction,
  runDueJobs,
  rushButtons,
  sendCallbackSafely,
  sendTextSafely,
  uuid,
} from "./spec-09-ticket-07-harness";

export {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  MAJOR_PROMPT,
  OTHER_CUSTOMER_CHAT,
  OTHER_CUSTOMER_PHONE,
  OTHER_CUSTOMER_USER,
  RUSH_PROMPT_TEXT,
  TITLE_PROMPT,
  bindCustomer,
  bindOtherCustomer,
  collectButtons,
  combinedText,
  completeDraft,
  findButtonData,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  latestRushOffer,
  makeDraft,
  makeQuotedDraft,
  messagesSince,
  persianDigits,
  publishPricesViaDashboard,
  restartOperations,
  resumeOrderAction,
  runDueJobs,
  rushButtons,
  sendCallbackSafely,
  sendTextSafely,
  uuid,
};

export const LEGACY_MAJOR_MAPPINGS = [
  { code: "medicine", label: "پزشکی" },
  { code: "dentistry", label: "دندان پزشکی" },
  { code: "pharmacy", label: "داروسازی" },
  { code: "internal_medicine", label: "بیماری‌های داخلی" },
  { code: "general_surgery", label: "جراحی عمومی" },
] as const;

export function legacyPricingRows() {
  const legacy = makeLegacyVersion(1, {
    publishedAt: new Date("2026-01-15T10:00:00.000Z"),
  });
  const migrated = makeMigratedExpandedVersion(legacy, 2, {
    publishedAt: new Date("2026-03-01T10:00:00.000Z"),
  });
  return { rows: [legacy, migrated], currentVersion: 2 };
}

export function installUpgradeStoreMethods(world: any) {
  world.conversations.listAll = async () =>
    [...world.conversations.rows.values()].map((row: any) =>
      structuredClone(row),
    );
  world.conversations.list = world.conversations.listAll;
  world.scheduler.listAll = async () =>
    structuredClone(world.scheduler.jobs);
  const retire = async (jobOrId: any, now?: Date) => {
    const job =
      typeof jobOrId === "string"
        ? world.scheduler.jobs.find((candidate: any) => candidate.id === jobOrId)
        : jobOrId;
    if (!job) throw new Error("job not found");
    const existing = world.scheduler.jobs.find(
      (candidate: any) =>
        candidate.id === job.id || candidate.dedupeKey === job.dedupeKey,
    );
    if (!existing) throw new Error("job not found");
    if (existing.status !== "done" && existing.status !== "failed") {
      existing.status = "done";
      existing.completedAt = new Date(now ?? world.clock.now());
      existing.lastError = null;
    }
  };
  world.scheduler.retire = retire;
  world.scheduler.retireJob = retire;
  return world;
}

export function createSpec09Ticket08World(options: Record<string, any> = {}) {
  const defaults = legacyPricingRows();
  return loginSpec09Ticket06World({ ...defaults, ...options }).then(
    ({ world, login, cookie }) => ({
      world: installUpgradeStoreMethods(world),
      login,
      cookie,
    }),
  );
}

export async function loginSpec09Ticket08World(
  options: Record<string, any> = {},
) {
  const { world, login, cookie } = await createSpec09Ticket08World(options);
  return { world, login, cookie };
}

export async function runIntakeUpgrade(world: any) {
  let module: any;
  try {
    module = await import("../../src/ops/intake-upgrade");
  } catch (error) {
    throw new Error(
      "upgrade interface src/ops/intake-upgrade must export runIntakeUpgrade: " +
        (error instanceof Error ? error.message : String(error)),
    );
  }
  if (typeof module.runIntakeUpgrade !== "function") {
    throw new Error(
      "upgrade interface src/ops/intake-upgrade must export runIntakeUpgrade",
    );
  }
  return module.runIntakeUpgrade({
    orders: world.ordersRepository,
    conversations: world.conversations,
    jobs: world.scheduler,
    pricing: world.pricing,
    clock: world.clock,
    idSource: world.idSource,
  });
}

export function seedJob(world: any, overrides: Record<string, any> = {}) {
  const now = world.clock.now();
  const job = {
    id: overrides.id ?? "legacy-job-" + (world.scheduler.jobs.length + 1),
    kind: overrides.kind ?? "telegram.send_message",
    dedupeKey:
      overrides.dedupeKey ??
      "legacy:" + (world.scheduler.jobs.length + 1),
    payload: structuredClone(overrides.payload ?? {}),
    runAt: new Date(overrides.runAt ?? now),
    status: overrides.status ?? "pending",
    attempts: overrides.attempts ?? 0,
    maxAttempts: overrides.maxAttempts ?? 8,
    backoffMs: overrides.backoffMs ?? 5000,
    lastError: overrides.lastError ?? null,
    completedAt: overrides.completedAt ?? null,
    lockedUntil: null,
    createdAt: new Date(now),
    updatedAt: new Date(now),
    ...overrides,
  };
  world.scheduler.jobs.push(job);
  return job;
}

export function legacyMajorMenuJob(
  chatId: string = CUSTOMER_CHAT,
  overrides: Record<string, any> = {},
) {
  return {
    id: "legacy-major-menu-job",
    kind: "telegram.send_message",
    dedupeKey: "update:301:reply:1",
    payload: {
      chatId,
      text: "رشتهٔ تحصیلی خود را انتخاب کنید.",
      replyMarkup: {
        inline_keyboard: [
          [{ text: "پزشکی", callback_data: "major:medicine" }],
          [{ text: "دندان پزشکی", callback_data: "major:dentistry" }],
        ],
      },
    },
    ...overrides,
  };
}

export function pendingJobsForChat(world: any, chatId: string) {
  return world.scheduler.jobs.filter(
    (job: any) =>
      job.status === "pending" &&
      job.kind === "telegram.send_message" &&
      job.payload?.chatId === chatId,
  );
}

export function pendingMajorPromptJobs(world: any, chatId: string) {
  return pendingJobsForChat(world, chatId).filter((job: any) => {
    const text = String(job.payload?.text ?? "");
    return text.includes("نام رشته تحصیلی");
  });
}

export function pendingRushPromptJobs(world: any, chatId: string) {
  return pendingJobsForChat(world, chatId).filter((job: any) =>
    JSON.stringify(job.payload).includes("rush:"),
  );
}

export function withoutUpdatedAt(order: any) {
  const { updatedAt: _updatedAt, ...rest } = order;
  return rest;
}
