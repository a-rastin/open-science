import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Pool } from "pg";
import { parseConfig, type AppConfig } from "./config";
import { createLogger, type Logger } from "./logger";
import { createServer } from "./server";
import { createOperations } from "./operations/index";
import {
  createCustomerRegistry,
  createJobSchedulerStore,
  createMaintenanceCleanupRepository,
  createManagerAuthRepository,
  createPostgresEnvironment,
  createTelegramUpdatesStore,
  scheduleJob,
} from "./adapters/postgres";
import { createTelegramBotGateway } from "./adapters/telegram";
import {
  normalizePhoneNumber,
  parseTelegramUpdate,
  VERIFICATION_BUTTON_LABEL,
  VERIFICATION_FOREIGN_CONTACT_MESSAGE,
  VERIFICATION_INVALID_MESSAGE,
  VERIFICATION_PROMPT,
  VERIFICATION_SUCCESS_MESSAGE,
} from "./telegram-update";
import { createManagerAuthentication } from "../modules/manager-console/index";
import {
  createJobScheduler,
  createMaintenanceScheduler,
} from "../modules/scheduling/index";
import type { TelegramUpdate } from "./operations/index";
import type { ReplyMarkup } from "../modules/notifications/index";

export interface RuntimeHandle {
  stop(): Promise<void>;
  port: number;
}

const MAX_REQUEST_BYTES = 55 * 1024 * 1024;
const MAX_WEBHOOK_BYTES = 1024 * 1024;

function hashesEqual(left: string | undefined, right: string): boolean {
  if (typeof left !== "string" || left.length === 0) return false;
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

function verificationKeyboard(): ReplyMarkup {
  return {
    keyboard: [[{ text: VERIFICATION_BUTTON_LABEL, request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
}

function sendPlain(
  response: ServerResponse,
  statusCode: number,
  body: string,
): void {
  const payload = Buffer.from(body, "utf8");
  response.writeHead(statusCode, {
    "content-type": "text/plain; charset=utf-8",
    "content-length": String(payload.length),
  });
  response.end(payload);
}

async function readBody(
  request: IncomingMessage,
  limitBytes: number,
): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > limitBytes) return null;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export async function startRuntime(
  env: Record<string, string | undefined> = process.env,
): Promise<RuntimeHandle> {
  const config: AppConfig = parseConfig(env);
  const logger: Logger = createLogger({ config });
  const clock = { now: () => new Date() };
  const idSource = { next: () => randomUUID() };

  mkdirSync(config.tempDir, { recursive: true });

  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 10,
  });
  pool.on("error", (error) => {
    logger.error("database_pool_error", {
      module: "platform",
      operation: "pool",
      error,
    });
  });

  const gateway = createTelegramBotGateway({
    botToken: config.telegramBotToken,
    logger,
  });

  const postgresEnv = createPostgresEnvironment({
    pool,
    clock,
    idSource,
    gateway,
    deliverablesGateway: gateway,
    deliveryChatId: config.telegramDeliveryChatId,
    supportUsername: config.supportUsername,
    supportEmail: config.supportEmail,
    channelUrl: config.channelUrl,
    logger,
  });

  const managerAuth = createManagerAuthentication({
    repository: createManagerAuthRepository(pool),
    clock,
    idSource,
    oneTimeCodeSource: {
      next: () => randomBytes(32).toString("base64url"),
    },
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });

  const operations = createOperations({
    uow: postgresEnv.uow,
    gateway,
    clock,
    idSource,
    managerChatId: config.telegramManagerChatId,
    supportUsername: config.supportUsername,
    supportEmail: config.supportEmail,
    channelUrl: config.channelUrl,
    logger,
  });

  const maintenanceRepository = createMaintenanceCleanupRepository(pool);
  const maintenanceScheduler = createMaintenanceScheduler({
    clock,
    scheduler: {
      schedule: (job) => scheduleJob(pool, job, clock.now()),
    },
    repository: maintenanceRepository,
    logger,
  });

  const jobStore = createJobSchedulerStore(pool);
  const jobScheduler = createJobScheduler({
    clock,
    store: jobStore,
    maintenance: maintenanceScheduler,
    handlers: {
      "telegram.send_message": (job) =>
        operations.handleJob({ ...job, payload: job.payload ?? {} }),
      "invoice.ensure": (job) =>
        operations.handleJob({ ...job, payload: job.payload ?? {} }),
      "telegram.send_document": (job) =>
        operations.handleJob({ ...job, payload: job.payload ?? {} }),
      "revision.deadline_due": (job) =>
        operations.handleJob({ ...job, payload: job.payload ?? {} }),
      "order.deadline_due": async (job) => {
        const payload = job.payload as { orderId?: unknown } | undefined;
        if (typeof payload?.orderId !== "string" || payload.orderId.length === 0) {
          throw new Error("Invalid order deadline job payload");
        }
        await operations.handleDeadlineDue(payload.orderId);
      },
      "maintenance.cleanup": (job) => maintenanceScheduler.handleJob(job),
    },
    logger,
  });

  const pricing = postgresEnv.createPricingModule(pool);
  const orders = postgresEnv.createOrdersModule(pool);
  const payments = postgresEnv.createPaymentsModule(pool);
  const deliverables = postgresEnv.createDeliverablesModule(pool);
  const revisions = postgresEnv.createRevisionsModule(pool);

  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
    pricing,
    orders,
    payments,
    deliverables,
    revisions,
    operations,
    logger,
  });

  async function answerCallbackBestEffort(update: TelegramUpdate) {
    if (update.kind !== "callback_query" || !update.callbackQueryId) return;
    try {
      await gateway.answerCallbackQuery({
        callbackQueryId: update.callbackQueryId,
      });
    } catch (error) {
      logger.warn("callback_query_answer_failed", {
        module: "webhook",
        operation: "answerCallbackQuery",
        error,
      });
    }
  }

  async function handleUnverifiedUpdate(
    client: any,
    update: TelegramUpdate,
  ): Promise<void> {
    const customers = createCustomerRegistry(client);

    if (update.kind === "message" && update.contact) {
      const contact = update.contact;
      if (!contact.userId || contact.userId !== update.userId) {
        await gateway.sendMessage({
          chatId: update.chatId,
          text: VERIFICATION_FOREIGN_CONTACT_MESSAGE,
          replyMarkup: verificationKeyboard(),
        });
        return;
      }
      const phone = normalizePhoneNumber(contact.phoneNumber);
      if (!phone) {
        await gateway.sendMessage({
          chatId: update.chatId,
          text: VERIFICATION_INVALID_MESSAGE,
          replyMarkup: verificationKeyboard(),
        });
        return;
      }
      await customers.verifyPhoneFromContact({
        chatId: update.chatId,
        telegramUserId: update.userId,
        phone,
        verifiedAt: clock.now(),
      });
      await gateway.sendMessage({
        chatId: update.chatId,
        text: VERIFICATION_SUCCESS_MESSAGE,
      });
      await operations.handleUpdate({
        ...update,
        text: "/start",
        contact: undefined,
      });
      return;
    }

    await answerCallbackBestEffort(update);
    await gateway.sendMessage({
      chatId: update.chatId,
      text: VERIFICATION_PROMPT,
      replyMarkup: verificationKeyboard(),
    });
  }

  async function handleWebhook(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    const providedSecret = Array.isArray(
      request.headers["x-telegram-bot-api-secret-token"],
    )
      ? request.headers["x-telegram-bot-api-secret-token"][0]
      : request.headers["x-telegram-bot-api-secret-token"];
    if (!hashesEqual(providedSecret, config.telegramWebhookSecret)) {
      sendPlain(response, 401, "unauthorized");
      return;
    }

    const rawBody = await readBody(request, MAX_WEBHOOK_BYTES);
    if (rawBody === null) {
      sendPlain(response, 413, "payload too large");
      return;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody.toString("utf8"));
    } catch {
      sendPlain(response, 400, "invalid json");
      return;
    }

    let parsed;
    try {
      parsed = parseTelegramUpdate(parsedJson);
    } catch (error) {
      logger.warn("webhook_update_invalid", {
        module: "webhook",
        operation: "parseUpdate",
        error,
      });
      sendPlain(response, 400, "invalid update");
      return;
    }

    try {
      const status = await postgresEnv.uow.transaction(async (client) => {
        const updates = createTelegramUpdatesStore(client);
        const state = await updates.beginUpdate(parsed.updateId, clock.now());
        if (state === "processed") return 200;
        if (state === "in_progress") return 503;

        const update = parsed.update;
        if (!update) {
          await updates.markProcessed(parsed.updateId, clock.now());
          return 200;
        }

        if (update.kind === "message" || update.kind === "callback_query") {
          const customers = createCustomerRegistry(client);
          const bound = await customers.resolveByChat(update.chatId);
          if (!bound) {
            await handleUnverifiedUpdate(client, update);
            await updates.markProcessed(parsed.updateId, clock.now());
            return 200;
          }
        }

        await operations.handleUpdate(update);
        await answerCallbackBestEffort(update);
        await updates.markProcessed(parsed.updateId, clock.now());
        return 200;
      });

      if (status === 200 && parsed.update && parsed.update.kind !== "pre_checkout_query") {
        void jobScheduler.runDue().catch((error) => {
          logger.error("scheduler_tick_failed", {
            module: "scheduling",
            operation: "runDue",
            error,
          });
        });
      }
      sendPlain(response, status, status === 200 ? "ok" : "retry");
    } catch (error) {
      logger.error("webhook_failed", {
        module: "webhook",
        operation: "handleUpdate",
        error,
      });
      sendPlain(response, 500, "error");
    }
  }

  const httpServer = createHttpServer(async (request, response) => {
    try {
      const host = request.headers.host ?? "localhost";
      const url = new URL(request.url ?? "/", `http://${host}`);
      if (url.pathname === "/telegram/webhook") {
        if ((request.method ?? "GET").toUpperCase() !== "POST") {
          sendPlain(response, 405, "method not allowed");
          return;
        }
        await handleWebhook(request, response);
        return;
      }

      const method = (request.method ?? "GET").toUpperCase();
      let payload: Buffer | undefined;
      if (method !== "GET" && method !== "HEAD") {
        const body = await readBody(request, MAX_REQUEST_BYTES);
        if (body === null) {
          sendPlain(response, 413, "payload too large");
          return;
        }
        payload = body;
      } else {
        request.resume();
      }

      const headers: Record<string, string | string[] | undefined> = {};
      for (const [key, value] of Object.entries(request.headers)) {
        headers[key] = value as string | string[] | undefined;
      }

      const injected = await app.inject({
        method,
        url: request.url ?? "/",
        remoteAddress: request.socket.remoteAddress,
        headers,
        payload,
      });

      const responseHeaders: Record<string, string | string[]> = {};
      for (const [key, value] of Object.entries(injected.headers)) {
        responseHeaders[key] = value;
      }
      response.writeHead(injected.statusCode, responseHeaders);
      response.end(injected.body);
    } catch (error) {
      logger.error("http_request_failed", {
        module: "server",
        operation: "request",
        error,
      });
      if (!response.headersSent) {
        sendPlain(response, 500, "internal error");
      } else {
        response.end();
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(config.port, "0.0.0.0", () => resolve());
  });

  const acquired = await jobScheduler.start();
  if (!acquired) {
    logger.warn("scheduler_lock_not_acquired", {
      module: "scheduling",
      operation: "start",
    });
  }

  let tickInFlight = false;
  async function tick() {
    if (tickInFlight) return;
    tickInFlight = true;
    try {
      const ran = await jobScheduler.runDue();
      if (ran > 0) {
        logger.info("scheduler_tick_completed", {
          module: "scheduling",
          operation: "runDue",
          jobsRun: ran,
        });
      }
    } catch (error) {
      logger.error("scheduler_tick_failed", {
        module: "scheduling",
        operation: "runDue",
        error,
      });
    } finally {
      tickInFlight = false;
    }
  }

  const interval = setInterval(() => {
    void tick();
  }, config.schedulerIntervalMs);
  void tick();

  logger.info("server_started", {
    module: "server",
    operation: "start",
    port: config.port,
    nodeEnv: config.nodeEnv,
    schedulerIntervalMs: config.schedulerIntervalMs,
  });

  let stopping: Promise<void> | null = null;
  function stop(): Promise<void> {
    if (stopping) return stopping;
    stopping = (async () => {
      clearInterval(interval);
      logger.info("server_stopping", {
        module: "server",
        operation: "stop",
      });
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
      await jobScheduler.shutdown({ timeoutMs: 5000 });
      await pool.end();
      logger.info("server_stopped", {
        module: "server",
        operation: "stop",
      });
    })();
    return stopping;
  }

  return { stop, port: config.port };
}
