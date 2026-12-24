import { describe, expect, it, vi } from "vitest";
import { createTelegramBotGateway } from "../../src/app/adapters/telegram";

describe("spec-03-ticket-01 Telegram gateway login-link preview suppression", () => {
  it("sends disable_web_page_preview when requested so Telegram does not fetch the one-time link", async () => {
    const calls: Array<{ url: string; body: any }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown, init: any) => {
        calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
        return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    try {
      const gateway = createTelegramBotGateway({ botToken: "123:TEST" });
      await gateway.sendMessage({
        chatId: "777000111",
        text: "https://manager.example.test/manager/login/verify?token=abc",
        disableWebPagePreview: true,
      });

      expect(calls).toHaveLength(1);
      expect(calls[0].url).toContain("/sendMessage");
      expect(calls[0].body.chat_id).toBe("777000111");
      expect(calls[0].body.disable_web_page_preview).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
