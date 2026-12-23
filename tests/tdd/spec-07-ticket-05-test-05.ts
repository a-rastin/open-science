import { describe, expect, it, vi } from "vitest";
import {
  ALLOWED_UPDATES,
  TICKET_SECRETS,
  createOutputCapture,
  jsonResponse,
  loadSetWebhookCommand,
  parseRequestBody,
  requestUrl,
  ticketEnv,
} from "./spec-07-ticket-05-harness";

describe("spec-07-ticket-05 one-off Telegram webhook registration command", () => {
  it("registers the dashboard webhook URL with the environment secret token and exact allowed updates", async () => {
    const calls: Array<{ url: string; init: any }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init: any) => {
        calls.push({ url: requestUrl(input), init });
        return jsonResponse({ ok: true, result: true }, 200);
      }),
    );

    try {
      const output = createOutputCapture();
      const runSetWebhookCommand = await loadSetWebhookCommand();

      const code = await runSetWebhookCommand({
        env: ticketEnv(),
        write: output.write,
        writeError: output.writeError,
      });

      expect(code).toBe(0);
      expect(calls).toHaveLength(1);
      const [call] = calls;
      expect(call.url).toBe(
        `https://api.telegram.org/bot${TICKET_SECRETS.botToken}/setWebhook`,
      );
      expect(String(call.init?.method ?? "").toUpperCase()).toBe("POST");

      const body = parseRequestBody(call.init?.body);
      expect(body.url).toBe("https://manager.example.test/telegram/webhook");
      expect(body.secret_token).toBe(TICKET_SECRETS.webhookSecret);
      expect(body.allowed_updates).toEqual([...ALLOWED_UPDATES]);

      expect(output.text()).not.toContain(TICKET_SECRETS.botToken);
      expect(output.text()).not.toContain(TICKET_SECRETS.webhookSecret);
      expect(output.text()).not.toContain(TICKET_SECRETS.databasePassword);
      expect(output.text()).not.toContain(TICKET_SECRETS.databaseUrl);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
