export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  telegramBotToken: string;
  telegramWebhookSecret: string;
  telegramManagerChatId: string;
  telegramDeliveryChatId: string;
  dashboardBaseUrl: string;
  supportUsername: string;
  supportEmail: string;
  channelUrl: string;
  tempDir: string;
  schedulerIntervalMs: number;
  loginChallengeTtlSeconds: number;
  sessionTtlSeconds: number;
  logLevel: string;
}

function required(env: Record<string, string | undefined>, key: string): string {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(`Invalid configuration: ${key} is required`);
  }
  return value;
}

function positiveInteger(
  env: Record<string, string | undefined>,
  key: string,
  defaultValue?: number,
): number {
  const raw = env[key]?.trim();
  if (!raw && defaultValue !== undefined) return defaultValue;
  if (!raw || !/^\d+$/.test(raw)) {
    throw new Error(`Invalid configuration: ${key} must be a positive integer`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Invalid configuration: ${key} must be a positive integer`);
  }
  return value;
}

export function parseConfig(env: Record<string, string | undefined>): AppConfig {
  const dashboardBaseUrl = required(env, "DASHBOARD_BASE_URL");
  try {
    const parsed = new URL(dashboardBaseUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("protocol");
  } catch {
    throw new Error("Invalid configuration: DASHBOARD_BASE_URL must be a valid URL");
  }

  return {
    nodeEnv: required(env, "NODE_ENV"),
    port: positiveInteger(env, "PORT"),
    databaseUrl: required(env, "DATABASE_URL"),
    telegramBotToken: required(env, "TELEGRAM_BOT_TOKEN"),
    telegramWebhookSecret: required(env, "TELEGRAM_WEBHOOK_SECRET"),
    telegramManagerChatId: required(env, "TELEGRAM_MANAGER_CHAT_ID"),
    telegramDeliveryChatId: required(env, "TELEGRAM_DELIVERY_CHAT_ID"),
    dashboardBaseUrl,
    supportUsername: required(env, "SUPPORT_USERNAME"),
    supportEmail: required(env, "SUPPORT_EMAIL"),
    channelUrl: required(env, "CHANNEL_URL"),
    tempDir: required(env, "TEMP_DIR"),
    schedulerIntervalMs: positiveInteger(env, "SCHEDULER_INTERVAL_MS", 5000),
    loginChallengeTtlSeconds: positiveInteger(env, "LOGIN_CHALLENGE_TTL_SECONDS", 600),
    sessionTtlSeconds: positiveInteger(env, "SESSION_TTL_SECONDS", 604800),
    logLevel: required(env, "LOG_LEVEL"),
  };
}
