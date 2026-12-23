import type { AppConfig } from "./config";
import type { ManagerAuthentication } from "../modules/manager-console/index";

export interface ServerGateway {
  sendMessage(input: { chatId: string; text: string }): Promise<{ messageId: number }>;
}

export interface ServerClock {
  now(): Date;
}

export interface ServerDependencies {
  config: AppConfig;
  managerAuth: ManagerAuthentication;
  gateway: ServerGateway;
  clock: ServerClock;
}

export interface InjectRequest {
  method: string;
  url: string;
  remoteAddress?: string;
  headers?: Record<string, string | string[] | undefined>;
  payload?: string;
}

export interface InjectResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

const SECURITY_HEADERS: Record<string, string> = {
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
};

function htmlPage(title: string, body: string): string {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
</head>
<body>
<main>
<h1>${title}</h1>
${body}
</main>
</body>
</html>`;
}

function render(statusCode: number, title: string, body: string): InjectResponse {
  return {
    statusCode,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "text/html; charset=utf-8",
    },
    body: htmlPage(title, body),
  };
}

function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

export function createServer({ config, managerAuth, gateway, clock }: ServerDependencies) {
  const attemptsByIp = new Map<string, number[]>();

  async function requestLogin(ip: string): Promise<InjectResponse> {
    const nowMs = clock.now().getTime();
    const windowStart = nowMs - RATE_LIMIT_WINDOW_MS;
    const recent = (attemptsByIp.get(ip) ?? []).filter((at) => at > windowStart);
    if (recent.length >= RATE_LIMIT_MAX) {
      attemptsByIp.set(ip, recent);
      return render(
        429,
        "درخواست‌های ورود بیش از حد مجاز است",
        "<p>تعداد درخواست‌های ورود از این نشانی بیش از حد مجاز است. لطفاً ده دقیقهٔ دیگر دوباره تلاش کنید.</p>",
      );
    }
    recent.push(nowMs);
    attemptsByIp.set(ip, recent);

    const { rawToken } = await managerAuth.createChallenge();
    const baseUrl = config.dashboardBaseUrl.replace(/\/+$/, "");
    const link = `${baseUrl}/manager/login/verify?token=${encodeURIComponent(rawToken)}`;

    try {
      await gateway.sendMessage({
        chatId: config.telegramManagerChatId,
        text: `لینک ورود مدیر:\n${link}`,
      });
    } catch {
      return render(
        502,
        "ارسال لینک ورود ناموفق بود",
        "<p>لینک ورود ارسال نشد. لطفاً دوباره تلاش کنید.</p>",
      );
    }

    return render(
      200,
      "لینک ورود ارسال شد",
      "<p>لینک ورود یک‌بارمصرف به گفتگوی تلگرام مدیر ارسال شد.</p>",
    );
  }

  return {
    async inject(request: InjectRequest): Promise<InjectResponse> {
      const method = request.method.toUpperCase();
      const pathname = new URL(request.url, "http://localhost").pathname;

      if (method === "GET" && pathname === "/manager/login") {
        return render(
          200,
          "ورود مدیر",
          `<p>برای ورود به پنل مدیریت، لینک ورود یک‌بارمصرف به تلگرام مدیر ارسال می‌شود.</p>
<form method="post" action="/manager/login/request">
<button type="submit">ارسال لینک ورود</button>
</form>`,
        );
      }

      if (method === "POST" && pathname === "/manager/login/request") {
        const forwarded = headerValue(request.headers, "x-forwarded-for")?.split(",")[0]?.trim();
        const ip = forwarded || request.remoteAddress || "unknown";
        return requestLogin(ip);
      }

      return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
    },
  };
}
