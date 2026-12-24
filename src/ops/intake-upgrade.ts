import {
  MAJOR_LABELS,
  type Degree,
  type Order,
  type PriceOptions,
} from "../modules/ordering/index";
import {
  MAJOR_PROMPT_FIVE_DEGREES,
  rushKeyboard,
  rushOptionsText,
} from "../app/operations/index";

export interface UpgradeConversation {
  chatId: string;
  step: string | null;
  draftOrderId: string | null;
  offerId?: string | null;
  offerVersion?: number | null;
  offerDegree?: Degree | null;
}

export interface UpgradeJob {
  id?: string;
  kind: string;
  dedupeKey?: string;
  status?: string;
  payload?: unknown;
  runAt?: Date;
}

export interface RunIntakeUpgradeDependencies {
  orders: {
    listAll(): Promise<Order[]>;
    getById(orderId: string): Promise<Order | null>;
    update(order: Order): Promise<void>;
  };
  conversations: {
    listAll?(): Promise<UpgradeConversation[]>;
    list?(): Promise<UpgradeConversation[]>;
    save(conversation: {
      chatId: string;
      step: string | null;
      draftOrderId: string | null;
      offerId?: string | null;
      offerVersion?: number | null;
      offerDegree?: Degree | null;
    }): Promise<void>;
  };
  jobs: {
    listAll?(): Promise<UpgradeJob[]>;
    schedule(job: {
      kind: string;
      dedupeKey: string;
      runAt: Date;
      payload: unknown;
      maxAttempts?: number;
      backoffMs?: number;
    }): Promise<unknown>;
    retire?(jobOrId: UpgradeJob | string, now?: Date): Promise<void>;
    retireJob?(jobOrId: UpgradeJob | string, now?: Date): Promise<void>;
  };
  pricing: {
    options(degree: Degree): Promise<PriceOptions>;
  };
  clock: { now(): Date };
  idSource: { next(): string };
}

const LEGACY_MAJOR_MENU_TEXT = "رشتهٔ تحصیلی خود را انتخاب کنید.";

function containsMajorCallback(value: unknown): boolean {
  if (typeof value === "string") return value.startsWith("major:");
  if (Array.isArray(value)) return value.some(containsMajorCallback);
  if (value && typeof value === "object") {
    return Object.values(value).some(containsMajorCallback);
  }
  return false;
}

function isObsoleteMajorMenuJob(job: UpgradeJob): boolean {
  if (job.kind !== "telegram.send_message") return false;
  const payload = job.payload as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object") return false;
  if (containsMajorCallback(payload.replyMarkup)) return true;
  return payload.text === LEGACY_MAJOR_MENU_TEXT;
}

function isCompleteUnquotedDraft(order: Order): order is Order & {
  degree: Degree;
  major: string;
  university: string;
  title: string;
} {
  return (
    order.state === "draft" &&
    order.university !== null &&
    order.degree !== null &&
    order.major !== null &&
    order.title !== null &&
    order.rush === null &&
    order.quoteVersion === null &&
    order.totalStars === null &&
    order.depositStars === null &&
    order.finalPaymentStars === null
  );
}

export async function runIntakeUpgrade({
  orders,
  conversations,
  jobs,
  pricing,
  clock,
  idSource,
}: RunIntakeUpgradeDependencies): Promise<void> {
  const rows = await orders.listAll();
  for (const order of rows) {
    if (
      order.major === null ||
      !Object.hasOwn(MAJOR_LABELS, order.major) ||
      order.major === MAJOR_LABELS[order.major]
    ) {
      continue;
    }
    await orders.update({
      ...order,
      major: MAJOR_LABELS[order.major],
      updatedAt: clock.now(),
    });
  }

  const existingJobs = jobs.listAll ? await jobs.listAll() : [];
  const retire = jobs.retire ?? jobs.retireJob;
  if (retire) {
    for (const job of existingJobs) {
      if (!isObsoleteMajorMenuJob(job)) continue;
      if (job.status === "done" || job.status === "failed") continue;
      await retire(job, clock.now());
    }
  }

  const conversationRows = conversations.listAll
    ? await conversations.listAll()
    : conversations.list
      ? await conversations.list()
      : [];
  for (const conversation of conversationRows) {
    if (!conversation.draftOrderId) continue;
    if (conversation.step === "major") {
      const order = await orders.getById(conversation.draftOrderId);
      if (
        order &&
        order.state === "draft" &&
        order.major === null
      ) {
        await jobs.schedule({
          kind: "telegram.send_message",
          dedupeKey: `intake-upgrade:major:${conversation.chatId}`,
          runAt: clock.now(),
          payload: {
            chatId: conversation.chatId,
            text: MAJOR_PROMPT_FIVE_DEGREES,
          },
        });
      }
      continue;
    }
    if (conversation.step !== "rush") continue;
    const order = await orders.getById(conversation.draftOrderId);
    if (!order || !isCompleteUnquotedDraft(order)) continue;
    const options = await pricing.options(order.degree);
    if (
      conversation.offerId &&
      conversation.offerVersion === options.version &&
      conversation.offerDegree === order.degree
    ) {
      continue;
    }
    const offerId = idSource.next();
    await conversations.save({
      chatId: conversation.chatId,
      step: "rush",
      draftOrderId: order.id,
      offerId,
      offerVersion: options.version,
      offerDegree: order.degree,
    });
    await jobs.schedule({
      kind: "telegram.send_message",
      dedupeKey: `intake-upgrade:rush:${conversation.chatId}`,
      runAt: clock.now(),
      payload: {
        chatId: conversation.chatId,
        text: rushOptionsText(options),
        replyMarkup: rushKeyboard(offerId),
      },
    });
  }
}

async function runCli(): Promise<number> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    process.stderr.write("Invalid configuration: DATABASE_URL is required\n");
    return 1;
  }
  const { Pool } = await import("pg");
  const { randomUUID } = await import("node:crypto");
  const {
    createConversationStore,
    createJobSchedulerStore,
    createOrdersRepository,
    createPricingRepository,
    scheduleJob,
  } = await import("../app/adapters/postgres");
  const { createPricing } = await import("../modules/ordering/index");
  const pool = new Pool({ connectionString: databaseUrl });
  const clock = { now: () => new Date() };
  const idSource = { next: () => randomUUID() };
  try {
    const jobStore = createJobSchedulerStore(pool);
    await runIntakeUpgrade({
      orders: createOrdersRepository(pool),
      conversations: createConversationStore(pool, clock),
      jobs: {
        listAll: () => jobStore.listAll!(),
        schedule: (job) => scheduleJob(pool, job, clock.now()),
        retire: (jobOrId, now) =>
          jobStore.retire!(
            typeof jobOrId === "string"
              ? jobOrId
              : { ...jobOrId, id: jobOrId.id ?? jobOrId.dedupeKey ?? "" },
            now,
          ),
      },
      pricing: createPricing({
        repository: createPricingRepository(pool),
        clock,
      }),
      clock,
      idSource,
    });
    process.stdout.write("Intake conversion upgrade complete\n");
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Intake conversion upgrade failed: ${message}\n`);
    return 1;
  } finally {
    await pool.end();
  }
}

if (
  typeof require !== "undefined" &&
  typeof module !== "undefined" &&
  require.main === module
) {
  void runCli().then((code) => {
    process.exitCode = code;
  });
}
