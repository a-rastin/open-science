import type { AppConfig } from "./config";
import {
  verifyCsrfToken,
  type ManagerAuthentication,
} from "../modules/manager-console/index";
import {
  DEGREE_LABELS,
  MAJOR_LABELS,
  MANAGER_CANCELLABLE_STATES,
  ORDER_STATE_LABELS,
  isOrderOverdue,
  type Order,
  type OrderListFilter,
  type Orders,
} from "../modules/ordering/index";
import type { Payment, Payments } from "../modules/payments/index";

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
  orders?: Orders;
  payments?: Payments;
  operations?: {
    acceptOrder(orderId: string): Promise<Order>;
    cancelOrder?(orderId: string): Promise<Order>;
  };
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

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const JALALI_DATE = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const PAYMENT_PURPOSE_LABELS: Record<Payment["purpose"], string> = {
  deposit: "پیش‌پرداخت",
  final_payment: "تسویه نهایی",
  revision_fee: "هزینهٔ بازنگری",
};

function toPersianDigits(value: number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

function formatJalali(date: Date | null | undefined): string {
  return date ? JALALI_DATE.format(date) : "—";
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

function decodePathPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function flashFromCookies(cookies: Record<string, string>): string | undefined {
  const rawFlash = cookies[FLASH_COOKIE];
  if (!rawFlash) return undefined;
  try {
    return decodeURIComponent(rawFlash);
  } catch {
    return undefined;
  }
}

export function createServer({
  config,
  managerAuth,
  gateway,
  clock,
  orders,
  payments,
  operations,
}: ServerDependencies) {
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

  function dashboard(
    session: { csrfToken: string },
    title: string,
    content: string,
  ): InjectResponse {
    const csrf = escapeHtml(session.csrfToken);
    return render(
      200,
      title,
      `${content}
<form method="post" action="/manager/logout">
<input type="hidden" name="csrf_token" value="${csrf}">
<button type="submit">خروج</button>
</form>`,
    );
  }

  async function orderPaymentRows(orderId: string): Promise<Payment[]> {
    return payments ? payments.listForOrder(orderId) : [];
  }

  function paymentSummary(orderPayments: Payment[]): string {
    if (orderPayments.length === 0) return "بدون پرداخت";
    return orderPayments
      .map(
        (payment) =>
          `پرداخت (${PAYMENT_PURPOSE_LABELS[payment.purpose]}): ${toPersianDigits(payment.amountStars)} ستاره`,
      )
      .join("، ");
  }

  async function ordersListPage(
    session: { csrfToken: string },
    filter: OrderListFilter | undefined,
  ): Promise<InjectResponse> {
    const orderList = orders ? await orders.list(filter) : [];
    const now = clock.now();
    const filters: Array<[string, string]> = [
      ["", "همه"],
      ["awaiting_acceptance", "در انتظار تأیید مدیر"],
      ["active", "فعال"],
      ["delivered", "تحویل‌شده"],
      ["cancelled", "لغوشده"],
    ];
    const nav = filters
      .map(([value, label]) => {
        const href = value ? `/manager/orders?filter=${value}` : "/manager/orders";
        return `<a href="${href}">${label}</a>`;
      })
      .join(" ");
    const items = await Promise.all(
      orderList.map(async (order) => {
        const orderPayments = await orderPaymentRows(order.id);
        const overdue = isOrderOverdue(order, now)
          ? ' <span class="overdue">مهلت گذشته</span>'
          : "";
        return `<li>
<a href="/manager/orders/${encodeURIComponent(order.id)}">${escapeHtml(order.title ?? "سفارش بدون عنوان")}</a>
<span>وضعیت: ${ORDER_STATE_LABELS[order.state]}</span>
<span>مهلت: ${formatJalali(order.deadlineAt)}</span>${overdue}
<span>${escapeHtml(paymentSummary(orderPayments))}</span>
</li>`;
      }),
    );
    const listMarkup =
      items.length > 0 ? `<ul>${items.join("\n")}</ul>` : "<p>سفارشی وجود ندارد.</p>";
    return dashboard(
      session,
      "سفارش‌ها",
      `<nav>${nav}</nav>
${listMarkup}`,
    );
  }

  async function orderDetailPage(
    session: { csrfToken: string },
    order: Order,
    options: { flash?: string; error?: string } = {},
  ): Promise<InjectResponse> {
    const orderPayments = await orderPaymentRows(order.id);
    const overdue = isOrderOverdue(order, clock.now())
      ? '<p class="overdue">مهلت گذشته</p>'
      : "";
    const flashBlock = options.flash
      ? `<p class="flash">${escapeHtml(options.flash)}</p>\n`
      : "";
    const errorBlock = options.error
      ? `<p class="error" role="alert">${escapeHtml(options.error)}</p>\n`
      : "";
    const acceptAction =
      order.state === "awaiting_acceptance"
        ? `<form method="post" action="/manager/orders/${encodeURIComponent(order.id)}/accept">
<input type="hidden" name="csrf_token" value="${escapeHtml(session.csrfToken)}">
<button type="submit">پذیرش سفارش</button>
</form>
`
        : "";
    const cancelAction = MANAGER_CANCELLABLE_STATES.includes(order.state)
      ? `<form method="post" action="/manager/orders/${encodeURIComponent(order.id)}/cancel">
<input type="hidden" name="csrf_token" value="${escapeHtml(session.csrfToken)}">
<button type="submit">لغو سفارش</button>
</form>
`
      : "";
    const degree =
      order.degree !== null ? DEGREE_LABELS[order.degree] : "—";
    const major = order.major !== null ? MAJOR_LABELS[order.major] : "—";
    const rush =
      typeof order.rush === "boolean"
        ? order.rush
          ? "عجله دارم"
          : "عادی"
        : "—";
    const quote = (value: number | null) =>
      value !== null ? `${toPersianDigits(value)} ستاره` : "—";
    const paymentMarkup =
      orderPayments.length > 0
        ? `<ul>${orderPayments
            .map(
              (payment) => `<li>
<span>پرداخت ${PAYMENT_PURPOSE_LABELS[payment.purpose]}: ${toPersianDigits(payment.amountStars)} ستاره</span>
<span>تاریخ پرداخت: ${formatJalali(payment.paidAt)}</span>
<span>تاریخ اعمال: ${formatJalali(payment.appliedAt)}</span>
</li>`,
            )
            .join("\n")}</ul>`
        : "<p>پرداختی ثبت نشده است.</p>";
    return dashboard(
      session,
      "جزئیات سفارش",
      `${flashBlock}${errorBlock}${overdue}
<dl>
<dt>شمارهٔ سفارش</dt><dd>${escapeHtml(order.id)}</dd>
<dt>شمارهٔ موبایل مشتری</dt><dd>${escapeHtml(order.customerPhone)}</dd>
<dt>دانشگاه</dt><dd>${escapeHtml(order.university ?? "—")}</dd>
<dt>مقطع تحصیلی</dt><dd>${escapeHtml(degree)}</dd>
<dt>رشتهٔ تحصیلی</dt><dd>${escapeHtml(major)}</dd>
<dt>عنوان</dt><dd>${escapeHtml(order.title ?? "—")}</dd>
<dt>زمان تحویل</dt><dd>${rush}</dd>
<dt>وضعیت</dt><dd>${ORDER_STATE_LABELS[order.state]}</dd>
<dt>مبلغ کل</dt><dd>${quote(order.totalStars)}</dd>
<dt>پیش‌پرداخت</dt><dd>${quote(order.depositStars)}</dd>
<dt>تسویه نهایی</dt><dd>${quote(order.finalPaymentStars)}</dd>
<dt>تاریخ ثبت</dt><dd>${formatJalali(order.createdAt)}</dd>
<dt>تاریخ پذیرش</dt><dd>${formatJalali(order.acceptedAt)}</dd>
<dt>تاریخ آماده‌سازی</dt><dd>${formatJalali(order.readyAt)}</dd>
<dt>مهلت</dt><dd>${formatJalali(order.deadlineAt)}</dd>
<dt>تاریخ لغو</dt><dd>${formatJalali(order.cancelledAt)}</dd>
</dl>
${acceptAction}${cancelAction}<section>
<h2>پرداخت‌ها</h2>
${paymentMarkup}
</section>`,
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
        return loginPage(flashFromCookies(cookies));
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
          const rawFilter = url.searchParams.get("filter");
          const allowedFilters: readonly string[] = [
            "awaiting_acceptance",
            "active",
            "delivered",
            "cancelled",
          ];
          const filter =
            rawFilter && allowedFilters.includes(rawFilter)
              ? (rawFilter as OrderListFilter)
              : undefined;
          return ordersListPage(session, filter);
        }

        if (method === "GET") {
          const detailMatch = /^\/manager\/orders\/([^/]+)$/.exec(pathname);
          if (detailMatch) {
            const orderId = decodePathPart(detailMatch[1]);
            const order = orders ? await orders.get(orderId) : null;
            if (!order) {
              return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
            }
            return orderDetailPage(session, order, {
              flash: flashFromCookies(cookies),
            });
          }
        }

        if (method === "POST") {
          const acceptMatch = /^\/manager\/orders\/([^/]+)\/accept$/.exec(pathname);
          if (acceptMatch) {
            const orderId = decodePathPart(acceptMatch[1]);
            const submittedCsrf = parseForm(request.payload).get("csrf_token") ?? undefined;
            if (!verifyCsrfToken(session.csrfToken, submittedCsrf)) {
              return render(
                400,
                "درخواست نامعتبر است",
                "<p>توکن امنیتی درخواست نامعتبر است. لطفاً صفحه را دوباره بارگذاری کنید.</p>",
              );
            }
            if (!operations) {
              return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
            }
            try {
              const accepted = await operations.acceptOrder(orderId);
              const flash = "سفارش با موفقیت پذیرفته شد.";
              return redirect(`/manager/orders/${encodeURIComponent(accepted.id)}`, {
                "set-cookie": `${FLASH_COOKIE}=${encodeURIComponent(flash)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=60`,
              });
            } catch (error) {
              const code = (error as { code?: string })?.code;
              if (code === "ORDER_NOT_FOUND") {
                return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
              }
              if (code !== "INVALID_STATE_TRANSITION") throw error;
              const order = orders ? await orders.get(orderId) : null;
              if (!order) {
                return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
              }
              return orderDetailPage(session, order, {
                error: "این عملیات در وضعیت فعلی سفارش مجاز نیست.",
              });
            }
          }
        }

        if (method === "POST") {
          const cancelMatch = /^\/manager\/orders\/([^/]+)\/cancel$/.exec(pathname);
          if (cancelMatch) {
            const orderId = decodePathPart(cancelMatch[1]);
            const submittedCsrf = parseForm(request.payload).get("csrf_token") ?? undefined;
            if (!verifyCsrfToken(session.csrfToken, submittedCsrf)) {
              return render(
                400,
                "درخواست نامعتبر است",
                "<p>توکن امنیتی درخواست نامعتبر است. لطفاً صفحه را دوباره بارگذاری کنید.</p>",
              );
            }
            if (!operations?.cancelOrder) {
              return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
            }
            try {
              const cancelled = await operations.cancelOrder(orderId);
              const flash = "سفارش با موفقیت لغو شد.";
              return redirect(`/manager/orders/${encodeURIComponent(cancelled.id)}`, {
                "set-cookie": `${FLASH_COOKIE}=${encodeURIComponent(flash)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=60`,
              });
            } catch (error) {
              const code = (error as { code?: string })?.code;
              if (code === "ORDER_NOT_FOUND") {
                return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
              }
              if (code !== "INVALID_STATE_TRANSITION") throw error;
              const order = orders ? await orders.get(orderId) : null;
              if (!order) {
                return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
              }
              return orderDetailPage(session, order, {
                error: "این سفارش در وضعیت فعلی قابل لغو نیست.",
              });
            }
          }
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
