import { parseConfig } from "../app/config";

export interface RunSetWebhookCommandOptions {
  env: Record<string, string | undefined>;
  write?: (line: string) => void;
  writeError?: (line: string) => void;
}

const ALLOWED_UPDATES = ["message", "callback_query", "pre_checkout_query"] as const;

function redactor(env: Record<string, string | undefined>): (text: string) => string {
  const secrets = new Set<string>();
  for (const [key, value] of Object.entries(env)) {
    if (!value) continue;
    if (/(SECRET|TOKEN|PASSWORD|DATABASE_URL)/i.test(key)) secrets.add(value);
  }
  const databaseUrl = env.DATABASE_URL;
  if (databaseUrl) {
    try {
      const parsed = new URL(databaseUrl);
      if (parsed.username) secrets.add(decodeURIComponent(parsed.username));
      if (parsed.password) secrets.add(decodeURIComponent(parsed.password));
    } catch {
      // Non-URL database values are still redacted literally above.
    }
  }
  const ordered = [...secrets].filter((value) => value.length > 0).sort((a, b) => b.length - a.length);
  return (text: string) => {
    let out = text;
    for (const secret of ordered) out = out.split(secret).join("[REDACTED]");
    out = out.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[REDACTED]");
    out = out.replace(/\b\d{6,}:[A-Za-z0-9_-]{10,}\b/g, "[REDACTED]");
    return out;
  };
}

export async function runSetWebhookCommand({
  env,
  write = (line) => { process.stdout.write(`${line}\n`); },
  writeError = (line) => { process.stderr.write(`${line}\n`); },
}: RunSetWebhookCommandOptions): Promise<number> {
  const redact = redactor(env);
  try {
    const config = parseConfig(env);
    const baseUrl = config.dashboardBaseUrl.replace(/\/+$/, "");

    const response = await fetch(
      `https://api.telegram.org/bot${config.telegramBotToken}/setWebhook`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: `${baseUrl}/telegram/webhook`,
          secret_token: config.telegramWebhookSecret,
          allowed_updates: [...ALLOWED_UPDATES],
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );

    let payload: any = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || payload?.ok !== true) {
      const description =
        typeof payload?.description === "string"
          ? payload.description
          : `Telegram setWebhook failed with status ${response.status}`;
      writeError(`Webhook registration failed: ${redact(description)}`);
      return 1;
    }

    write(`Webhook registered: ${baseUrl}/telegram/webhook`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeError(`Webhook registration failed: ${redact(message)}`);
    return 1;
  }
}

if (
  typeof require !== "undefined" &&
  typeof module !== "undefined" &&
  require.main === module
) {
  void runSetWebhookCommand({ env: process.env }).then((code) => {
    process.exitCode = code;
  });
}
