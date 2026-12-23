import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TICKET_SECRETS,
  createOutputCapture,
  jsonResponse,
  loadSetWebhookCommand,
  ticketEnv,
} from "./spec-07-ticket-05-harness";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("spec-07-ticket-05 webhook registration command failures and secret handling", () => {
  it("exits non-zero and redacts secrets when Telegram rejects the webhook registration", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            ok: false,
            error_code: 400,
            description: `Bad Request: bot ${TICKET_SECRETS.botToken} secret ${TICKET_SECRETS.webhookSecret}`,
          },
          400,
        ),
      ),
    );
    const output = createOutputCapture();
    const runSetWebhookCommand = await loadSetWebhookCommand();

    const code = await runSetWebhookCommand({
      env: ticketEnv(),
      write: output.write,
      writeError: output.writeError,
    });

    expect(code).not.toBe(0);
    expect(output.text()).not.toContain(TICKET_SECRETS.botToken);
    expect(output.text()).not.toContain(TICKET_SECRETS.webhookSecret);
    expect(output.text()).not.toContain(TICKET_SECRETS.databasePassword);
  });

  it("exits non-zero and never prints the bot token or webhook secret when the HTTP request throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error(
          `request failed for https://api.telegram.org/bot${TICKET_SECRETS.botToken}/setWebhook secret_token=${TICKET_SECRETS.webhookSecret}`,
        );
      }),
    );
    const output = createOutputCapture();
    const runSetWebhookCommand = await loadSetWebhookCommand();

    const code = await runSetWebhookCommand({
      env: ticketEnv(),
      write: output.write,
      writeError: output.writeError,
    });

    expect(code).not.toBe(0);
    expect(output.text()).not.toContain(TICKET_SECRETS.botToken);
    expect(output.text()).not.toContain(TICKET_SECRETS.webhookSecret);
    expect(output.text()).not.toContain(TICKET_SECRETS.databasePassword);
  });

  it("fails fast without calling Telegram when required environment values are missing and names the variable without echoing secrets", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const runSetWebhookCommand = await loadSetWebhookCommand();

    for (const key of [
      "TELEGRAM_WEBHOOK_SECRET",
      "TELEGRAM_BOT_TOKEN",
      "DASHBOARD_BASE_URL",
    ]) {
      const output = createOutputCapture();
      const code = await runSetWebhookCommand({
        env: ticketEnv({ [key]: undefined }),
        write: output.write,
        writeError: output.writeError,
      });

      expect(code, `missing ${key} must exit non-zero`).not.toBe(0);
      expect(fetchSpy, `missing ${key} must not call Telegram`).not.toHaveBeenCalled();
      expect(output.text()).toContain(key);
      expect(output.text()).not.toContain(TICKET_SECRETS.botToken);
      expect(output.text()).not.toContain(TICKET_SECRETS.webhookSecret);
      expect(output.text()).not.toContain(TICKET_SECRETS.databasePassword);
    }
  });
});
