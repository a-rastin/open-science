import type { AppConfig } from "./config";
import {
  verifyCsrfToken,
  type ManagerAuthentication,
} from "../modules/manager-console/index";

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
  headers: Record<string, string | string[]>;
  body: string;
}

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const SESSION_COOKIE = "os_manager_session";
const FLASH_COOKIE = "os_manager_flash";

const SECURITY_HEADERS: Record<string, string> = {
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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

function render(
  statusCode: number,
  title: string,
  body: string,
  headers: Record<string, string | string[]> = {},
): InjectResponse {
  return {
    statusCode,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "text/html; charset=utf-8",
      ...headers,
    },
    body: htmlPage(title, body),
  };
}

function redirect(location: string, headers: Record<string, string | string[]> = {}): InjectResponse {
  return {
    statusCode: 303,
    headers: {
      ...SECURITY_HEADERS,
      location,
      ...headers,
    },
    body: "",
  };
}

function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const key = Object.keys(headers).find(
    (candidate) => candidate.toLowerCase() === name.toLowerCase(),
  );
  if (!key) return undefined;
  const value = headers[key];
  return Array.isArray(value) ? value[0] : value;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    const name = part.slice(0, separator).trim();
    if (!name) continue;
    cookies[name] = part.slice(separator + 1).trim();
  }
  return cookies;
}

function parseForm(payload: string | undefined): URLSearchParams {
  return new URLSearchParams(payload ?? "");
}

export function createServer({ config, managerAuth, gateway, clock }: ServerDependencies) {
  const attemptsByIp = new Map<string, number[]>();

  function loginPage(flash: string | undefined): InjectResponse {
    const flashBlock = flash ? `<p class="flash">${escapeHtml(flash)}</p>\n` : "";
    return render(
      200,
      "ورود مدیر",
      `${flashBlock}<p>برای ورود به پنل مدیریت، لینک ورود یک‌بارمصرفه به تلگرام مدیر ارسال می‌شود.</p>
<form method="post" action="/manager/login/request">
<button type="submit">ارسال لینک ورود</button>
</form>`,
    );
  }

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

  async function verifyLogin(rawToken: string): Promise<InjectResponse> {
    try {
      const { rawSessionToken } = await managerAuth.verifyChallenge(rawToken);
      return redirect("/manager/orders", {
        "set-cookie": `${SESSION_COOKIE}=${rawSessionToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${config.sessionTtlSeconds}`,
      });
    } catch (error) {
      if ((error as { code?: string })?.code !== "AUTH_INVALID") throw error;
      return render(
        400,
        "ورود ناموفق بود",
        '<p data-error-code="AUTH_INVALID">لینک ورود نامعتبر یا منقضی شده است. لطفاً لینک تازه دریافت کنید.</p>',
      );
    }
  }

  function dashboard(session: { csrfToken: string }): InjectResponse {
    const csrf = escapeHtml(session.csrfToken);
    return render(
      200,
      "سفارش‌ها",
      `<p>به پنل مدیریت خوش آمدید. فهرست سفارش‌ها به‌زودی در این صفحه نمایش داده می‌شود.</p>
<form method="post" action="/manager/logout">
<input type="hidden" name="csrf_token" value="${csrf}">
<button type="submit">خروج</button>
</form>`,
    );
  }

  async function logout(
    rawSessionToken: string,
    session: { csrfToken: string },
    submittedCsrf: string | undefined,
  ): Promise<InjectResponse> {
    if (!verifyCsrfToken(session.csrfToken, submittedCsrf)) {
      return render(
        400,
        "درخواست نامعتبر است",
        "<p>توکن امنیتی درخواست نامعتبر است. لطفاً صفحه را دوباره بارگذاری کنید.</p>",
      );
    }

    await managerAuth.logout(rawSessionToken);
    const flash = "شما از حساب مدیر خارج شدید.";
    return redirect("/manager/login", {
      "set-cookie": [
        `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`,
        `${FLASH_COOKIE}=${encodeURIComponent(flash)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=60`,
      ],
    });
  }

  return {
    async inject(request: InjectRequest): Promise<InjectResponse> {
      const method = request.method.toUpperCase();
      const url = new URL(request.url, "http://localhost");
      const pathname = url.pathname;
      const cookies = parseCookies(headerValue(request.headers, "cookie"));

      if (method === "GET" && pathname === "/manager/login") {
        let flash: string | undefined;
        const rawFlash = cookies[FLASH_COOKIE];
        if (rawFlash) {
          try {
            flash = decodeURIComponent(rawFlash);
          } catch {
            flash = undefined;
          }
        }
        return loginPage(flash);
      }

      if (method === "POST" && pathname === "/manager/login/request") {
        const forwarded = headerValue(request.headers, "x-forwarded-for")?.split(",")[0]?.trim();
        const ip = forwarded || request.remoteAddress || "unknown";
        return requestLogin(ip);
      }

      if (method === "GET" && pathname === "/manager/login/verify") {
        return verifyLogin(url.searchParams.get("token") ?? "");
      }

      if (pathname === "/manager" || pathname.startsWith("/manager/")) {
        const rawSessionToken = cookies[SESSION_COOKIE];
        const session = rawSessionToken
          ? await managerAuth.authenticate(rawSessionToken)
          : null;
        if (!session || !rawSessionToken) {
          return redirect("/manager/login");
        }

        if (method === "GET" && pathname === "/manager/orders") {
          return dashboard(session);
        }

        if (method === "POST" && pathname === "/manager/logout") {
          return logout(rawSessionToken, session, parseForm(request.payload).get("csrf_token") ?? undefined);
        }

        return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
      }

      return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
    },
  };
}
