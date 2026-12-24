import { managerStyles } from "./manager-styles";
import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  rmSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import type { AppConfig } from "./config";
import type { Logger } from "./logger";
import {
  PRICE_AMOUNT_FIELDS,
  PRICE_DEGREES,
  PRICE_EDITOR_AMOUNT_FIELDS,
  PRICE_EDITOR_FIELD_LABELS,
  PRICE_FIELD_LABELS,
  normalizeStarAmount,
  verifyCsrfToken,
  type ManagerAuthentication,
  type PriceAmountField,
} from "../modules/manager-console/index";
import {
  DEGREE_LABELS,
  DomainError,
  MAJOR_LABELS,
  MANAGER_CANCELLABLE_STATES,
  ORDER_STATE_LABELS,
  isExpandedPriceList,
  isOrderOverdue,
  type Order,
  type OrderListFilter,
  type Orders,
  type PriceList,
  type PriceVersion,
  type Pricing,
} from "../modules/ordering/index";
import {
  PAYMENT_PURPOSE_LABELS,
  paymentReadModel,
  type Payment,
  type PaymentStatus,
  type Payments,
} from "../modules/payments/index";
import type { RevisionRequest, Revisions } from "../modules/revisions/index";
import {
  MAX_PACKAGE_BYTES,
  cleanupStaleTempFiles,
  type Deliverables,
  type TelegramFileRef,
} from "../modules/deliverables/index";

export interface ServerGateway {
  sendMessage(input: {
    chatId: string;
    text: string;
    disableWebPagePreview?: boolean;
  }): Promise<{ messageId: number }>;
}

export interface ServerClock {
  now(): Date;
}

export interface ServerDependencies {
  config: AppConfig;
  managerAuth: ManagerAuthentication;
  gateway: ServerGateway;
  clock: ServerClock;
  pricing?: Pricing;
  orders?: Orders;
  payments?: Payments;
  deliverables?: Deliverables;
  revisions?: Revisions;
  operations?: {
    acceptOrder(orderId: string): Promise<Order>;
    cancelOrder?(orderId: string): Promise<Order>;
    confirmRevision?(revisionId: string): Promise<unknown>;
    uploadDeliverable?(
      orderId: string,
      ref: TelegramFileRef,
    ): Promise<{ version: unknown; order: Order }>;
  };
  logger?: Logger;
}

export interface InjectRequest {
  method: string;
  url: string;
  remoteAddress?: string;
  headers?: Record<string, string | string[] | undefined>;
  payload?: string | Uint8Array;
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
const PACKAGE_TOO_LARGE_MESSAGE =
  "حجم بستهٔ تحویل بیش از حد مجاز است. حداکثر حجم مجاز ۵۰ مگابایت است.";
const UPLOAD_SUCCESS_FLASH =
  "بستهٔ تحویل با موفقیت بارگذاری شد و سفارش در انتظار تسویهٔ نهایی است.";
const REVISION_UPLOAD_SUCCESS_FLASH =
  "بستهٔ تحویل بازنگری با موفقیت بارگذاری شد و سفارش به وضعیت تحویل‌شده بازگشت.";
const UPLOAD_WRONG_STATE_MESSAGE =
  "بارگذاری بستهٔ تحویل فقط برای سفارش در حال نگارش یا در انتظار تسویه مجاز است.";
const UPLOAD_RELAY_FAILED_MESSAGE =
  "ارسال بستهٔ تحویل به تلگرام ناموفق بود. لطفاً دوباره تلاش کنید.";
const UPLOAD_MISSING_FILE_MESSAGE = "فایل بستهٔ تحویل ارسال نشده است.";
const UPLOAD_INVALID_MULTIPART_MESSAGE =
  "درخواست بارگذاری بستهٔ تحویل نامعتبر است.";

let uploadQueue: Promise<void> = Promise.resolve();

async function withUploadLock<T>(work: () => Promise<T>): Promise<T> {
  const previous = uploadQueue;
  let release!: () => void;
  uploadQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

const SECURITY_HEADERS: Record<string, string> = {
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": `default-src 'none'; style-src 'sha256-${createHash("sha256").update(managerStyles).digest("base64")}'; form-action 'self'; frame-ancestors 'none'`,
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

const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  applied: "اعمال‌شده",
  unattached: "اعمال‌نشده",
  refunded: "بازپرداخت‌شده",
};

const REVISION_STATUS_LABELS: Record<RevisionRequest["status"], string> = {
  submitted: "ثبت‌شده",
  confirmed: "تأییدشده",
  fulfilled: "انجام‌شده",
  withdrawn: "پس‌گرفته‌شده",
};

const REVISION_CHARGE_LABELS: Record<NonNullable<RevisionRequest["chargeKind"]>, string> = {
  free: "رایگان",
  fee: "هزینه",
};

function toPersianDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

function formatJalali(date: Date | null | undefined): string {
  return date ? JALALI_DATE.format(date) : "—";
}

function revisionFeePaymentStateLabel(
  request: RevisionRequest,
  orderPayments: Payment[],
): string {
  if (!request.feeRequired) return "بدون نیاز به پرداخت";
  const feePayments = orderPayments
    .filter(
      (payment) =>
        payment.purpose === "revision_fee" &&
        payment.revisionRequestId === request.id,
    )
    .map(paymentReadModel);
  if (feePayments.some((payment) => payment.status === "applied")) {
    return "پرداخت‌شده";
  }
  if (feePayments.some((payment) => payment.status === "refunded")) {
    return "بازپرداخت‌شده";
  }
  return "پرداخت‌نشده";
}

function isRevisionOverdue(request: RevisionRequest, now: Date): boolean {
  if (request.status !== "confirmed") return false;
  if (request.deadlineMissedAt !== null) return true;
  return (
    request.turnaroundDeadlineAt !== null &&
    now.getTime() > request.turnaroundDeadlineAt.getTime()
  );
}

function htmlPage(title: string, body: string, toolbar: string): string {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${managerStyles}</style>
</head>
<body>
<header><div class="masthead">
<div class="brand"><svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36" fill="none"><rect width="36" height="36" rx="9" fill="#22796e"/><path d="M7 10q5-1 11 3 6-4 11-3v15q-6-1-11 3-5-4-11-3zM18 13v15" stroke="white" stroke-width="2" stroke-linejoin="round"/></svg>علم باز</div>
${toolbar}
</div></header>
<main class="${toolbar ? "workspace" : "compact"}">
<p class="eyebrow">پنل مدیریت</p>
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
  toolbar = "",
): InjectResponse {
  return {
    statusCode,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "text/html; charset=utf-8",
      ...headers,
    },
    body: htmlPage(title, body, toolbar),
  };
}

function redirect(
  location: string,
  headers: Record<string, string | string[]> = {},
  statusCode = 303,
): InjectResponse {
  return {
    statusCode,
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

function parseForm(payload: string | Uint8Array | undefined): URLSearchParams {
  return new URLSearchParams(typeof payload === "string" ? payload : new TextDecoder().decode(payload));
}

function payloadBuffer(payload: string | Uint8Array | undefined): Buffer {
  if (payload === undefined) return Buffer.alloc(0);
  if (typeof payload === "string") return Buffer.from(payload, "utf8");
  if (Buffer.isBuffer(payload)) return payload;
  return Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength);
}

function multipartBoundary(contentType: string | undefined): string | null {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType ?? "");
  if (!match) return null;
  const boundary = (match[1] ?? match[2] ?? "").trim();
  return boundary.length > 0 ? boundary : null;
}

interface MultipartPart {
  fieldName: string;
  fileName: string | null;
  start: number;
  end: number;
}

function parseMultipartParts(body: Buffer, boundary: string): MultipartPart[] {
  const delimiter = Buffer.from(`--${boundary}`, "latin1");
  let position = body.indexOf(delimiter);
  if (position === -1) throw new Error("multipart boundary not found");
  position += delimiter.length;
  const parts: MultipartPart[] = [];
  for (;;) {
    if (position + 1 < body.length && body[position] === 0x2d && body[position + 1] === 0x2d) {
      return parts;
    }
    if (body[position] !== 0x0d || body[position + 1] !== 0x0a) {
      throw new Error("malformed multipart delimiter");
    }
    position += 2;
    const headerEnd = body.indexOf(Buffer.from("\r\n\r\n", "latin1"), position);
    if (headerEnd === -1) throw new Error("malformed multipart headers");
    const headerBlock = body.subarray(position, headerEnd).toString("utf8");
    const nextBoundary = body.indexOf(
      Buffer.from(`\r\n--${boundary}`, "latin1"),
      headerEnd + 4,
    );
    if (nextBoundary === -1) throw new Error("unterminated multipart part");
    let fieldName = "";
    let fileName: string | null = null;
    for (const line of headerBlock.split("\r\n")) {
      if (!line.toLowerCase().startsWith("content-disposition:")) continue;
      const nameMatch = /(?:^|;)\s*name="([^"]*)"/i.exec(line);
      if (nameMatch) fieldName = nameMatch[1];
      const fileNameMatch = /(?:^|;)\s*filename="([^"]*)"/i.exec(line);
      if (fileNameMatch) fileName = fileNameMatch[1];
    }
    if (!fieldName) throw new Error("multipart part missing name");
    parts.push({ fieldName, fileName, start: headerEnd + 4, end: nextBoundary });
    position = nextBoundary + 2 + delimiter.length;
  }
}

function multipartFieldValue(
  body: Buffer,
  parts: MultipartPart[],
  fieldName: string,
): string | undefined {
  const part = parts.find(
    (candidate) => candidate.fieldName === fieldName && candidate.fileName === null,
  );
  return part ? body.subarray(part.start, part.end).toString("utf8") : undefined;
}

function writeMultipartFile(
  targetPath: string,
  body: Buffer,
  part: MultipartPart,
): void {
  let fd: number | undefined;
  try {
    fd = openSync(targetPath, "w");
    let written = 0;
    const chunkSize = 1024 * 1024;
    for (let offset = part.start; offset < part.end; offset += chunkSize) {
      const end = Math.min(part.end, offset + chunkSize);
      const length = end - offset;
      if (written + length > MAX_PACKAGE_BYTES) {
        throw new DomainError("PACKAGE_TOO_LARGE", PACKAGE_TOO_LARGE_MESSAGE);
      }
      writeSync(fd, body, offset, length);
      written += length;
    }
  } catch (error) {
    if (fd !== undefined) {
      closeSync(fd);
      fd = undefined;
    }
    rmSync(targetPath, { force: true });
    throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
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
  pricing,
  orders,
  payments,
  deliverables,
  revisions,
  operations,
  logger,
}: ServerDependencies) {
  cleanupStaleTempFiles(config.tempDir);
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
        disableWebPagePreview: true,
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
      return redirect(
        "/manager/orders",
        {
          "set-cookie": `${SESSION_COOKIE}=${rawSessionToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${config.sessionTtlSeconds}`,
        },
        302,
      );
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
    status = 200,
    options: { logout?: boolean } = {},
  ): InjectResponse {
    const csrf = escapeHtml(session.csrfToken);
    const nav = `<nav aria-label="ناوبری مدیریت"><a href="/manager/orders">سفارش‌ها</a><a href="/manager/revisions">بازنگری‌ها</a><a href="/manager/prices">قیمت‌ها</a></nav>`;
    const logoutForm =
      options.logout === false
        ? ""
        : `<form method="post" action="/manager/logout">
<input type="hidden" name="csrf_token" value="${csrf}">
<button type="submit">خروج</button>
</form>`;
    return render(status, title, content, {}, `${nav}${logoutForm ? `\n${logoutForm}` : ""}`);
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
        return `<a href="${href}"${value === (filter ?? "") ? ' aria-current="true"' : ""}>${label}</a>`;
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
      items.length > 0 ? `<ul>${items.join("\n")}</ul>` : '<p class="empty">سفارشی وجود ندارد.</p>';
    return dashboard(
      session,
      "سفارش‌ها",
      `<nav class="filters" aria-label="فیلتر سفارش‌ها">${nav}</nav>
${listMarkup}`,
    );
  }

  async function orderDetailPage(
    session: { csrfToken: string },
    order: Order,
    options: {
      flash?: string;
      error?: string;
      errorCode?: string;
      status?: number;
    } = {},
  ): Promise<InjectResponse> {
    const orderPayments = await orderPaymentRows(order.id);
    const orderRevisions = revisions ? await revisions.listByOrder(order.id) : [];
    const now = clock.now();
    const overdue = isOrderOverdue(order, now)
      ? '<p class="overdue">مهلت گذشته</p>'
      : "";
    const flashBlock = options.flash
      ? `<p class="flash">${escapeHtml(options.flash)}</p>\n`
      : "";
    const errorBlock = options.error
      ? `<p class="error" role="alert"${options.errorCode ? ` data-error-code="${escapeHtml(options.errorCode)}"` : ""}>${escapeHtml(options.error)}</p>\n`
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
<button class="danger" type="submit">لغو سفارش</button>
</form>
`
      : "";
    const uploadAction =
      order.state === "in_progress" ||
      order.state === "awaiting_final_payment" ||
      (order.state === "in_revision" && Boolean(revisions))
        ? `<form method="post" action="/manager/orders/${encodeURIComponent(order.id)}/deliverable" enctype="multipart/form-data">
<input type="hidden" name="csrf_token" value="${escapeHtml(session.csrfToken)}">
<input type="file" name="package" aria-label="بستهٔ تحویل" accept=".zip,application/zip" required>
<button type="submit">بارگذاری بستهٔ تحویل</button>
</form>
`
        : "";
    const degree =
      order.degree !== null ? DEGREE_LABELS[order.degree] : "—";
    const major =
      order.major !== null
        ? Object.hasOwn(MAJOR_LABELS, order.major)
          ? MAJOR_LABELS[order.major]
          : order.major
        : "—";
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
            .map((payment) => {
              const read = paymentReadModel(payment);
              const attention = read.needsAttention
                ? '<span class="payment-attention">نیازمند بررسی</span>'
                : "";
              const refundAction =
                read.refundedAt === null
                  ? `<form method="post" action="/manager/payments/${encodeURIComponent(payment.id)}/refund">
<input type="hidden" name="csrf_token" value="${escapeHtml(session.csrfToken)}">
<button class="danger" type="submit">بازپرداخت پرداخت</button>
</form>`
                  : "";
              return `<li>
<span>پرداخت ${escapeHtml(read.purposeLabel)}: ${toPersianDigits(read.amountStars)} ستاره</span>
<span>شناسه کاربر تلگرام: ${escapeHtml(read.telegramUserId)}</span>
<span>شناسه پرداخت تلگرام: ${escapeHtml(read.telegramPaymentChargeId)}</span>
<span>تاریخ پرداخت: ${formatJalali(read.paidAt)}</span>
<span>تاریخ اعمال: ${formatJalali(read.appliedAt)}</span>
<span>تاریخ بازپرداخت: ${formatJalali(read.refundedAt)}</span>
<span>وضعیت پرداخت: ${PAYMENT_STATUS_LABELS[read.status]}</span>${attention ? `\n${attention}` : ""}
${refundAction}
</li>`;
            })
            .join("\n")}</ul>`
        : "<p>پرداختی ثبت نشده است.</p>";
    const revisionMarkup =
      orderRevisions.length > 0
        ? `<ul>${orderRevisions
            .map((request) => {
              const contentParts: string[] = [];
              if (request.contentText !== null) {
                contentParts.push(
                  `<p>متن درخواست بازنگری: ${escapeHtml(request.contentText)}</p>`,
                );
              }
              if (request.docxFileName !== null) {
                contentParts.push(
                  `<p>فایل docx: ${escapeHtml(request.docxFileName)} — ${toPersianDigits(request.docxFileSize ?? 0)} بایت</p>`,
                );
              }
              const chargeLabel = request.chargeKind
                ? REVISION_CHARGE_LABELS[request.chargeKind]
                : "—";
              const feePaymentState = revisionFeePaymentStateLabel(
                request,
                orderPayments,
              );
              const confirmForm =
                request.status === "submitted"
                  ? `<form method="post" action="/manager/revisions/${encodeURIComponent(request.id)}/confirm">
<input type="hidden" name="csrf_token" value="${escapeHtml(session.csrfToken)}">
<button type="submit">تأیید درخواست بازنگری</button>
</form>`
                  : "";
              const revisionOverdue = isRevisionOverdue(request, now)
                ? '<span class="overdue">مهلت بازنگری گذشته</span>'
                : "";
              return `<li>
<span>وضعیت بازنگری: ${REVISION_STATUS_LABELS[request.status]}</span>
<span>نوع هزینه: ${chargeLabel}</span>
<span>وضعیت پرداخت هزینهٔ بازنگری: ${feePaymentState}</span>
<span>زمان ثبت: ${formatJalali(request.createdAt)}</span>
<span>زمان تأیید: ${formatJalali(request.confirmedAt)}</span>
<span>مهلت بازنگری: ${formatJalali(request.turnaroundDeadlineAt)}</span>${revisionOverdue}
${contentParts.join("\n")}
${confirmForm}
</li>`;
            })
            .join("\n")}</ul>`
        : "<p>درخواست بازنگری ثبت نشده است.</p>";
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
${acceptAction}${cancelAction}${uploadAction}<section>
<h2>پرداخت‌ها</h2>
${paymentMarkup}
</section>
<section>
<h2>درخواست‌های بازنگری</h2>
${revisionMarkup}
</section>`,
      options.status ?? 200,
    );
  }

  async function revisionsQueuePage(
    session: { csrfToken: string },
    flash: string | undefined,
  ): Promise<InjectResponse> {
    const requests = revisions ? await revisions.listForDashboard() : [];
    const now = clock.now();
    const flashBlock = flash
      ? `<p class="flash">${escapeHtml(flash)}</p>\n`
      : "";
    const items = await Promise.all(
      requests.map(async (request) => {
        const order = orders ? await orders.get(request.orderId) : null;
        const indicators: string[] = [];
        if (request.contentText !== null) indicators.push("متن");
        if (request.docxFileName !== null) {
          indicators.push(`docx: ${escapeHtml(request.docxFileName)}`);
        }
        const contentIndicator =
          indicators.length > 0 ? indicators.join("، ") : "—";
        const feeState = request.feeRequired ? "هزینه" : "رایگان";
        const orderPayments = payments
          ? await payments.listForOrder(request.orderId)
          : [];
        const feePaymentState = revisionFeePaymentStateLabel(
          request,
          orderPayments,
        );
        const confirmForm =
          request.status === "submitted"
            ? `<form method="post" action="/manager/revisions/${encodeURIComponent(request.id)}/confirm">
<input type="hidden" name="csrf_token" value="${escapeHtml(session.csrfToken)}">
<button type="submit">تأیید درخواست بازنگری</button>
</form>`
            : "";
        const revisionOverdue = isRevisionOverdue(request, now)
          ? '<span class="overdue">مهلت بازنگری گذشته</span>'
          : "";
        return `<li>
<a href="/manager/orders/${encodeURIComponent(request.orderId)}">${escapeHtml(order?.title ?? request.orderId)}</a>
<span>وضعیت: ${REVISION_STATUS_LABELS[request.status]}</span>
<span>محتوا: ${contentIndicator}</span>
<span>وضعیت هزینهٔ بازنگری: ${feeState}</span>
<span>وضعیت پرداخت هزینهٔ بازنگری: ${feePaymentState}</span>
<span>زمان ثبت: ${formatJalali(request.createdAt)}</span>
<span>مهلت بازنگری: ${formatJalali(request.turnaroundDeadlineAt)}</span>${revisionOverdue}
${confirmForm}
</li>`;
      }),
    );
    const listMarkup =
      items.length > 0 ? `<ul>${items.join("\n")}</ul>` : '<p class="empty">درخواست بازنگری وجود ندارد.</p>';
    return dashboard(
      session,
      "درخواست‌های بازنگری",
      `${flashBlock}${listMarkup}`,
    );
  }

  async function uploadDeliverableRoute(
    session: { csrfToken: string },
    orderId: string,
    request: InjectRequest,
  ): Promise<InjectResponse> {
    const upload = operations?.uploadDeliverable;
    const delivery = deliverables;
    if (!upload || !delivery) {
      return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
    }
    const contentType = headerValue(request.headers, "content-type");
    const boundary = multipartBoundary(contentType);
    if (!boundary) {
      return render(
        400,
        "درخواست نامعتبر است",
        `<p>${UPLOAD_INVALID_MULTIPART_MESSAGE}</p>`,
      );
    }
    const body = payloadBuffer(request.payload);
    let parts: MultipartPart[];
    try {
      parts = parseMultipartParts(body, boundary);
    } catch {
      return render(
        400,
        "درخواست نامعتبر است",
        `<p>${UPLOAD_INVALID_MULTIPART_MESSAGE}</p>`,
      );
    }
    const submittedCsrf = multipartFieldValue(body, parts, "csrf_token");
    if (!verifyCsrfToken(session.csrfToken, submittedCsrf)) {
      return render(
        400,
        "درخواست نامعتبر است",
        "<p>توکن امنیتی درخواست نامعتبر است. لطفاً صفحه را دوباره بارگذاری کنید.</p>",
      );
    }
    const packagePart = parts.find(
      (part) => part.fieldName === "package" && part.fileName !== null,
    );
    const initialOrder = orders ? await orders.get(orderId) : null;
    if (!initialOrder) {
      return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
    }
    if (
      initialOrder.state !== "in_progress" &&
      initialOrder.state !== "awaiting_final_payment" &&
      !(initialOrder.state === "in_revision" && revisions)
    ) {
      return orderDetailPage(session, initialOrder, {
        errorCode: "INVALID_STATE_TRANSITION",
        error: UPLOAD_WRONG_STATE_MESSAGE,
      });
    }
    if (!packagePart) {
      return orderDetailPage(session, initialOrder, {
        status: 400,
        error: UPLOAD_MISSING_FILE_MESSAGE,
      });
    }
    return withUploadLock(async () => {
      const order = orders ? await orders.get(orderId) : null;
      if (!order) {
        return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
      }
      if (
        order.state !== "in_progress" &&
        order.state !== "awaiting_final_payment" &&
        !(order.state === "in_revision" && revisions)
      ) {
        return orderDetailPage(session, order, {
          errorCode: "INVALID_STATE_TRANSITION",
          error: UPLOAD_WRONG_STATE_MESSAGE,
        });
      }
      const successFlash =
        order.state === "in_revision"
          ? REVISION_UPLOAD_SUCCESS_FLASH
          : UPLOAD_SUCCESS_FLASH;
      if (order.state === "in_revision" && revisions) {
        const request = await revisions.findActiveForOrder(order.id);
        if (!request || request.status !== "confirmed") {
          return orderDetailPage(session, order, {
            errorCode: "REVISION_NOT_EDITABLE",
            error:
              "برای بارگذاری بستهٔ تحویل بازنگری، درخواست بازنگری تأییدشده لازم است.",
          });
        }
      }
      mkdirSync(config.tempDir, { recursive: true });
      const uploadPath = join(config.tempDir, `${randomUUID()}.upload`);
      let written = false;
      try {
        writeMultipartFile(uploadPath, body, packagePart);
        written = true;
        const ref = await delivery.preparePackage(uploadPath);
        const { order: updated } = await upload(orderId, ref);
        return redirect(`/manager/orders/${encodeURIComponent(updated.id)}`, {
          "set-cookie": `${FLASH_COOKIE}=${encodeURIComponent(successFlash)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=60`,
        });
      } catch (error) {
        const code = (error as { code?: string })?.code;
        const currentOrder = orders ? await orders.get(orderId) : null;
        if (!currentOrder) {
          return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
        }
        if (code === "PACKAGE_TOO_LARGE") {
          return orderDetailPage(session, currentOrder, {
            status: 413,
            errorCode: code,
            error: PACKAGE_TOO_LARGE_MESSAGE,
          });
        }
        if (code === "PACKAGE_INVALID") {
          return orderDetailPage(session, currentOrder, {
            errorCode: code,
            error:
              error instanceof DomainError
                ? error.message
                : "بستهٔ تحویل نامعتبر است.",
          });
        }
        if (code === "INVALID_STATE_TRANSITION") {
          return orderDetailPage(session, currentOrder, {
            errorCode: code,
            error: UPLOAD_WRONG_STATE_MESSAGE,
          });
        }
        if (code === "REVISION_NOT_EDITABLE") {
          return orderDetailPage(session, currentOrder, {
            errorCode: code,
            error:
              error instanceof Error
                ? error.message
                : "درخواست بازنگری تأییدشده‌ای برای این سفارش وجود ندارد.",
          });
        }
        if (code === "ORDER_NOT_FOUND") {
          return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
        }
        return orderDetailPage(session, currentOrder, {
          status: 502,
          error: UPLOAD_RELAY_FAILED_MESSAGE,
        });
      } finally {
        if (written) rmSync(uploadPath, { force: true });
      }
    });
  }

  const PRICE_FORM_TO_LIST: Record<PriceAmountField, keyof PriceList> = {
    professional_base: "professionalBase",
    clinical_base: "clinicalBase",
    rush_surcharge: "rushSurcharge",
    revision_fee: "revisionFee",
  };
  const PRICE_LIST_TO_FORM: Record<string, string> = {
    subspecialtyBase: "subspecialty_base",
    clinicalBase: "clinical_base",
    professionalBase: "professional_base",
    phdBase: "phd_base",
    mastersBase: "masters_base",
    subspecialtyEnabled: "subspecialty_enabled",
    clinicalEnabled: "clinical_enabled",
    professionalEnabled: "professional_enabled",
    phdEnabled: "phd_enabled",
    mastersEnabled: "masters_enabled",
    rushSurcharge: "rush_surcharge",
    revisionFee: "revision_fee",
  };
  const PRICE_ERROR_FIELD_ORDER: readonly string[] = [
    ...PRICE_EDITOR_AMOUNT_FIELDS,
    ...PRICE_DEGREES.map((entry) => `${entry.prefix}_enabled`),
  ];
  const PRICE_ENABLED_FIELDS: readonly string[] = PRICE_DEGREES.map(
    (entry) => `${entry.prefix}_enabled`,
  );
  const PRICE_FORM_ID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const PRICE_HISTORY_PAGE_SIZE = 10;
  const PRICE_UNAVAILABLE = "در دسترس نیست";

  function priceUnavailablePage(
    session: { csrfToken: string },
    code: string,
    message: string,
  ): InjectResponse {
    return dashboard(
      session,
      "قیمت‌ها در دسترس نیستند",
      `<p class="error" role="alert" data-error-code="${escapeHtml(code)}">${escapeHtml(message)}</p>`,
      409,
      { logout: false },
    );
  }

  function priceValidationErrorPage(
    generalErrors: string[],
    fieldErrors: Record<string, string>,
  ): InjectResponse {
    const items: string[] = [];
    for (const field of PRICE_ERROR_FIELD_ORDER) {
      const message = fieldErrors[field];
      if (message) {
        items.push(
          `<li data-error-field="${field}">${escapeHtml(message)}</li>`,
        );
      }
    }
    for (const message of generalErrors) {
      items.push(`<li>${escapeHtml(message)}</li>`);
    }
    return render(
      400,
      "خطا در انتشار قیمت‌ها",
      `<p class="error" role="alert">اطلاعات واردشده برای انتشار قیمت‌ها معتبر نیست.</p>
<ul>${items.join("\n")}</ul>`,
    );
  }

  async function pricesEditorPage(
    session: { csrfToken: string },
    savedVersion: number | undefined,
    before: number | undefined,
  ): Promise<InjectResponse> {
    if (!pricing) {
      return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
    }
    let editor: { current: PriceVersion; versions: PriceVersion[] };
    try {
      editor = await pricing.editor();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === "PRICING_UNAVAILABLE") {
        return priceUnavailablePage(
          session,
          code,
          error instanceof Error ? error.message : "قیمت‌ها در دسترس نیستند.",
        );
      }
      throw error;
    }
    const current = editor.current;
    const savedBlock =
      savedVersion !== undefined &&
      Number.isSafeInteger(savedVersion) &&
      savedVersion > 0
        ? `<p class="flash">نسخهٔ ثبت‌شده: <strong>${toPersianDigits(savedVersion)}</strong></p>\n`
        : "";
    const currentBlock = `<p>نسخهٔ جاری: <strong>${toPersianDigits(current.version)}</strong></p>`;
    const currentValues = current as unknown as Record<string, unknown>;
    const allPaused = PRICE_DEGREES.every(
      ({ prefix }) => currentValues[`${prefix}Enabled`] === false,
    );
    const pauseBlock = allPaused
      ? `<p class="error" role="alert" data-paused-intake>ثبت سفارش جدید موقتاً متوقف است.</p>\n`
      : "";
    const degreeFieldMarkup = PRICE_DEGREES.map(({ prefix, label }) => {
      const baseField = `${prefix}_base`;
      const baseValue = currentValues[`${prefix}Base`];
      const enabledValue = currentValues[`${prefix}Enabled`];
      const enabled = typeof enabledValue === "boolean" ? enabledValue : true;
      const display =
        typeof baseValue === "number" ? toPersianDigits(baseValue) : "";
      return `<div class="field">
<label for="${baseField}">${PRICE_EDITOR_FIELD_LABELS[baseField as keyof typeof PRICE_EDITOR_FIELD_LABELS]} (ستاره)</label>
<input id="${baseField}" name="${baseField}" type="text" inputmode="numeric" value="${display}" required>
<fieldset>
<legend>${label}: وضعیت</legend>
<label><input id="${prefix}_enabled_1" name="${prefix}_enabled" type="radio" value="1"${enabled ? " checked" : ""} required> فعال</label>
<label><input id="${prefix}_enabled_0" name="${prefix}_enabled" type="radio" value="0"${enabled ? "" : " checked"} required> غیرفعال</label>
</fieldset>
</div>`;
    });
    const otherFieldMarkup = (["rush_surcharge", "revision_fee"] as const).map(
      (field) => {
        const value = currentValues[PRICE_FORM_TO_LIST[field]];
        return `<div class="field">
<label for="${field}">${PRICE_FIELD_LABELS[field]} (ستاره)</label>
<input id="${field}" name="${field}" type="text" inputmode="numeric" value="${typeof value === "number" ? toPersianDigits(value) : ""}" required>
</div>`;
      },
    );
    const fieldMarkup = [...degreeFieldMarkup, ...otherFieldMarkup].join("\n");
    const olderThan =
      before === undefined
        ? editor.versions
        : editor.versions.filter((version) => version.version < before);
    const pageVersions = olderThan.slice(0, PRICE_HISTORY_PAGE_SIZE);
    const historyItems = pageVersions.map((version) => {
      const publisher = version.managerChatId
        ? `شناسهٔ مدیر: ${escapeHtml(toPersianDigits(version.managerChatId))}`
        : "راه‌اندازی اولیه";
      const row = version as unknown as Record<string, unknown>;
      const degreeSpans = PRICE_DEGREES.map(({ prefix, label }) => {
        const value = row[`${prefix}Base`];
        const rendered =
          typeof value === "number"
            ? toPersianDigits(value)
            : PRICE_UNAVAILABLE;
        return `<span>${label} (ستاره): ${rendered}</span>`;
      }).join("\n");
      const switchSpans = PRICE_DEGREES.map(({ prefix, label }) => {
        const enabled = row[`${prefix}Enabled`];
        const rendered =
          typeof enabled === "boolean"
            ? enabled
              ? "فعال"
              : "غیرفعال"
            : PRICE_UNAVAILABLE;
        return `<span>${label}: ${rendered}</span>`;
      }).join("\n");
      return `<li>
<span>نسخهٔ ${toPersianDigits(version.version)}</span>
<span>${publisher}</span>
<span>زمان انتشار: ${formatJalali(version.publishedAt)}</span>
${degreeSpans}
<span>${PRICE_EDITOR_FIELD_LABELS.rush_surcharge} (ستاره): ${toPersianDigits(version.rushSurcharge)}</span>
<span>${PRICE_EDITOR_FIELD_LABELS.revision_fee} (ستاره): ${toPersianDigits(version.revisionFee)}</span>
${switchSpans}
</li>`;
    });
    const lastDisplayed = pageVersions.at(-1);
    const olderLink =
      olderThan.length > PRICE_HISTORY_PAGE_SIZE && lastDisplayed
        ? `<p class="history-more"><a href="/manager/prices?before=${lastDisplayed.version}">نمایش نسخه‌های قدیمی‌تر</a></p>`
        : "";
    const historyMarkup =
      historyItems.length > 0
        ? `<ul>${historyItems.join("\n")}</ul>${olderLink ? `\n${olderLink}` : ""}`
        : "<p>نسخه‌ای ثبت نشده است.</p>";
    return dashboard(
      session,
      "قیمت‌ها",
      `${savedBlock}${currentBlock}${pauseBlock}
<form method="post" action="/manager/prices">
<input type="hidden" name="form_id" value="${randomUUID()}">
<input type="hidden" name="csrf_token" value="${escapeHtml(session.csrfToken)}">
${fieldMarkup}
<button type="submit">انتشار قیمت‌ها</button>
</form>
<section>
<h2>تاریخچهٔ قیمت‌ها</h2>
${historyMarkup}
</section>`,
      200,
      { logout: false },
    );
  }

  async function publishPricesRoute(
    session: { csrfToken: string },
    request: InjectRequest,
  ): Promise<InjectResponse> {
    if (!pricing) {
      return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
    }
    const params = parseForm(request.payload);
    const csrfValues = params.getAll("csrf_token");
    if (
      csrfValues.length !== 1 ||
      !verifyCsrfToken(session.csrfToken, csrfValues[0])
    ) {
      return render(
        400,
        "درخواست نامعتبر است",
        '<p class="error" role="alert" data-error-code="INVALID_CSRF">توکن امنیتی درخواست نامعتبر است. لطفاً صفحه را دوباره بارگذاری کنید.</p>',
      );
    }

    const expandedFields = new Set<string>([
      ...PRICE_EDITOR_AMOUNT_FIELDS,
      ...PRICE_ENABLED_FIELDS,
    ]);
    const legacyAmountFields = new Set<string>(PRICE_AMOUNT_FIELDS);
    const currentPrices = await pricing.getCurrent();
    const allowsLegacyForm =
      currentPrices === null || !isExpandedPriceList(currentPrices);
    const hasExpandedSubmission = [...expandedFields].some(
      (name) => !legacyAmountFields.has(name) && params.has(name),
    );
    const useLegacyForm = allowsLegacyForm && !hasExpandedSubmission;
    const generalErrors: string[] = [];
    const fieldErrors: Record<string, string> = {};
    const allowedFields = new Set<string>([
      "form_id",
      "csrf_token",
      ...(useLegacyForm ? PRICE_AMOUNT_FIELDS : expandedFields),
    ]);
    const extras = new Set(
      [...params.keys()].filter((key) => !allowedFields.has(key)),
    );
    if (extras.size > 0) {
      generalErrors.push("فیلد ناشناخته‌ای در فرم ارسال شده است.");
    }

    const formIds = params.getAll("form_id");
    let formId: string | null = null;
    if (formIds.length !== 1) {
      generalErrors.push("شناسهٔ فرم باید دقیقاً یک بار ارسال شود.");
    } else if (!PRICE_FORM_ID_PATTERN.test(formIds[0])) {
      generalErrors.push("شناسهٔ فرم نامعتبر است.");
    } else {
      formId = formIds[0];
    }

    let prices: PriceList | null = null;
    if (useLegacyForm) {
      const parsedAmounts: Partial<Record<PriceAmountField, number>> = {};
      for (const field of PRICE_AMOUNT_FIELDS) {
        const values = params.getAll(field);
        if (values.length !== 1) {
          fieldErrors[field] = `${PRICE_FIELD_LABELS[field]} باید دقیقاً یک بار وارد شود.`;
          continue;
        }
        const value = normalizeStarAmount(values[0]);
        if (value === null) {
          fieldErrors[field] =
            "مقدار واردشده باید فقط شامل رقم‌های فارسی یا انگلیسی باشد.";
          continue;
        }
        parsedAmounts[field] = value;
      }
      const allParsed = PRICE_AMOUNT_FIELDS.every(
        (field) => parsedAmounts[field] !== undefined,
      );
      if (allParsed) {
        prices = {
          professionalBase: parsedAmounts.professional_base as number,
          clinicalBase: parsedAmounts.clinical_base as number,
          rushSurcharge: parsedAmounts.rush_surcharge as number,
          revisionFee: parsedAmounts.revision_fee as number,
        };
        const calculationErrors = pricing.priceErrors(prices);
        for (const [modelKey, message] of Object.entries(calculationErrors)) {
          if (!message) continue;
          const field = PRICE_LIST_TO_FORM[modelKey];
          if (field && !fieldErrors[field]) fieldErrors[field] = message;
        }
      }
    } else {
      const parsedAmounts: Record<string, number> = {};
      for (const field of PRICE_EDITOR_AMOUNT_FIELDS) {
        const values = params.getAll(field);
        if (values.length !== 1) {
          fieldErrors[field] = `${PRICE_EDITOR_FIELD_LABELS[field]} باید دقیقاً یک بار وارد شود.`;
          continue;
        }
        const value = normalizeStarAmount(values[0]);
        if (value === null) {
          fieldErrors[field] =
            "مقدار واردشده باید فقط شامل رقم‌های فارسی یا انگلیسی باشد.";
          continue;
        }
        parsedAmounts[field] = value;
      }
      const parsedEnabled: Record<string, boolean> = {};
      for (const { prefix, label } of PRICE_DEGREES) {
        const field = `${prefix}_enabled`;
        const values = params.getAll(field);
        if (values.length !== 1 || (values[0] !== "0" && values[0] !== "1")) {
          fieldErrors[field] = `وضعیت فعال بودن ${label} باید دقیقاً مشخص شود.`;
          continue;
        }
        parsedEnabled[field] = values[0] === "1";
      }
      const allParsed =
        PRICE_EDITOR_AMOUNT_FIELDS.every(
          (field) => parsedAmounts[field] !== undefined,
        ) &&
        PRICE_ENABLED_FIELDS.every(
          (field) => parsedEnabled[field] !== undefined,
        );
      if (allParsed) {
        prices = {
          subspecialtyBase: parsedAmounts.subspecialty_base,
          clinicalBase: parsedAmounts.clinical_base,
          professionalBase: parsedAmounts.professional_base,
          phdBase: parsedAmounts.phd_base,
          mastersBase: parsedAmounts.masters_base,
          subspecialtyEnabled: parsedEnabled.subspecialty_enabled,
          clinicalEnabled: parsedEnabled.clinical_enabled,
          professionalEnabled: parsedEnabled.professional_enabled,
          phdEnabled: parsedEnabled.phd_enabled,
          mastersEnabled: parsedEnabled.masters_enabled,
          rushSurcharge: parsedAmounts.rush_surcharge,
          revisionFee: parsedAmounts.revision_fee,
        };
        const calculationErrors = pricing.priceErrors(prices);
        for (const [modelKey, message] of Object.entries(calculationErrors)) {
          if (!message) continue;
          const field = PRICE_LIST_TO_FORM[modelKey];
          if (field && !fieldErrors[field]) fieldErrors[field] = message;
        }
      }
    }

    if (
      generalErrors.length > 0 ||
      Object.values(fieldErrors).some((message) => Boolean(message))
    ) {
      return priceValidationErrorPage(generalErrors, fieldErrors);
    }

    try {
      const published = await pricing.publish(
        { chatId: config.telegramManagerChatId },
        formId as string,
        prices as PriceList,
      );
      return redirect(`/manager/prices?saved=${published.version}`);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const message =
        error instanceof Error ? error.message : "انتشار قیمت‌ها ناموفق بود.";
      if (code === "PRICING_UNAVAILABLE") {
        return render(
          409,
          "قیمت‌ها در دسترس نیستند",
          `<p class="error" role="alert" data-error-code="${escapeHtml(code)}">${escapeHtml(message)}</p>`,
        );
      }
      if (
        code === "PRICE_FORM_CONFLICT" ||
        code === "INVALID_PRICE_LIST" ||
        code === "INVALID_INPUT"
      ) {
        return render(
          code === "PRICE_FORM_CONFLICT" ? 409 : 400,
          "انتشار قیمت‌ها ناموفق بود",
          `<p class="error" role="alert" data-error-code="${escapeHtml(code)}">${escapeHtml(message)}</p>`,
        );
      }
      throw error;
    }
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

  async function handleInject(
    request: InjectRequest,
    method: string,
    url: URL,
  ): Promise<InjectResponse> {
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
        const token = escapeHtml(url.searchParams.get("token") ?? "");
        return render(
          200,
          "تأیید ورود مدیر",
          `<form method="post" action="/manager/login/verify">
<input type="hidden" name="token" value="${token}">
<button type="submit">ورود به پنل مدیریت</button>
</form>`,
          { "cache-control": "no-store" },
        );
      }

      if (method === "POST" && pathname === "/manager/login/verify") {
        return verifyLogin(parseForm(request.payload).get("token") ?? "");
      }

      if (pathname === "/manager" || pathname.startsWith("/manager/")) {
        const rawSessionToken = cookies[SESSION_COOKIE];
        const session = rawSessionToken
          ? await managerAuth.authenticate(rawSessionToken)
          : null;
        if (!session || !rawSessionToken) {
          return redirect("/manager/login");
        }

        if (method === "GET" && pathname === "/manager/prices") {
          const rawSaved = url.searchParams.get("saved");
          const savedVersion =
            rawSaved !== null && /^[1-9]\d*$/.test(rawSaved)
              ? Number(rawSaved)
              : undefined;
          const rawBefore = url.searchParams.get("before");
          const before =
            rawBefore !== null && /^[1-9]\d*$/.test(rawBefore)
              ? Number(rawBefore)
              : undefined;
          return pricesEditorPage(session, savedVersion, before);
        }

        if (method === "POST" && pathname === "/manager/prices") {
          return publishPricesRoute(session, request);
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

        if (method === "GET" && pathname === "/manager/revisions") {
          return revisionsQueuePage(session, flashFromCookies(cookies));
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
          const uploadMatch = /^\/manager\/orders\/([^/]+)\/deliverable$/.exec(pathname);
          if (uploadMatch) {
            const orderId = decodePathPart(uploadMatch[1]);
            return uploadDeliverableRoute(session, orderId, request);
          }
        }

        if (method === "POST") {
          const confirmMatch = /^\/manager\/revisions\/([^/]+)\/confirm$/.exec(pathname);
          if (confirmMatch) {
            const revisionId = decodePathPart(confirmMatch[1]);
            const submittedCsrf = parseForm(request.payload).get("csrf_token") ?? undefined;
            if (!verifyCsrfToken(session.csrfToken, submittedCsrf)) {
              return render(
                400,
                "درخواست نامعتبر است",
                "<p>توکن امنیتی درخواست نامعتبر است. لطفاً صفحه را دوباره بارگذاری کنید.</p>",
              );
            }
            if (!operations?.confirmRevision) {
              return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
            }
            try {
              await operations.confirmRevision(revisionId);
              const flash = "درخواست بازنگری با موفقیت تأیید شد.";
              return redirect("/manager/revisions", {
                "set-cookie": `${FLASH_COOKIE}=${encodeURIComponent(flash)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=60`,
              });
            } catch (error) {
              const code = (error as { code?: string })?.code;
              if (code === "REVISION_NOT_FOUND") {
                return render(
                  404,
                  "درخواست بازنگری یافت نشد",
                  "<p>درخواست بازنگری یافت نشد.</p>",
                );
              }
              if (
                code === "REVISION_FEE_UNPAID" ||
                code === "PRICING_UNAVAILABLE" ||
                code === "REVISION_NOT_EDITABLE" ||
                code === "INVALID_STATE_TRANSITION"
              ) {
                const message =
                  error instanceof Error
                    ? error.message
                    : "این درخواست بازنگری در وضعیت فعلی قابل تأیید نیست.";
                return render(
                  409,
                  "تأیید بازنگری ناممکن است",
                  `<p data-error-code="${escapeHtml(code)}">${escapeHtml(message)}</p>`,
                );
              }
              throw error;
            }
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

        if (method === "POST") {
          const refundMatch = /^\/manager\/payments\/([^/]+)\/refund$/.exec(pathname);
          if (refundMatch) {
            const paymentId = decodePathPart(refundMatch[1]);
            const submittedCsrf = parseForm(request.payload).get("csrf_token") ?? undefined;
            if (!verifyCsrfToken(session.csrfToken, submittedCsrf)) {
              return render(
                400,
                "درخواست نامعتبر است",
                "<p>توکن امنیتی درخواست نامعتبر است. لطفاً صفحه را دوباره بارگذاری کنید.</p>",
              );
            }
            if (!payments) {
              return render(404, "یافت نشد", "<p>صفحهٔ درخواستی یافت نشد.</p>");
            }
            const payment = await payments.getPaymentById(paymentId);
            if (!payment) {
              return render(404, "پرداخت یافت نشد", "<p>پرداخت مورد نظر یافت نشد.</p>");
            }
            const order = orders ? await orders.get(payment.orderId) : null;
            if (!order) {
              return render(404, "سفارش یافت نشد", "<p>سفارش مورد نظر یافت نشد.</p>");
            }
            try {
              await payments.refundPayment(paymentId);
              const flash = "بازپرداخت پرداخت با موفقیت انجام شد.";
              return redirect(`/manager/orders/${encodeURIComponent(order.id)}`, {
                "set-cookie": `${FLASH_COOKIE}=${encodeURIComponent(flash)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=60`,
              });
            } catch (error) {
              const code = (error as { code?: string })?.code;
              const message =
                error instanceof Error
                  ? error.message
                  : "بازپرداخت پرداخت در وضعیت فعلی امکان‌پذیر نیست.";
              const status = code === "PAYMENT_REFUND_FAILED" ? 502 : 409;
              return orderDetailPage(session, order, {
                status,
                errorCode: code,
                error: message,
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
  }

  return {
    async inject(request: InjectRequest): Promise<InjectResponse> {
      const method = request.method.toUpperCase();
      const url = new URL(request.url, "http://localhost");
      const requestId =
        headerValue(request.headers, "x-request-id")?.trim() || randomUUID();
      const operation = `${method} ${url.pathname}`;
      try {
        const response = await handleInject(request, method, url);
        logger?.info("request_completed", {
          module: "dashboard",
          operation,
          requestId,
          statusCode: response.statusCode,
        });
        return response;
      } catch (error) {
        logger?.error("request_failed", {
          module: "dashboard",
          operation,
          requestId,
          error,
        });
        throw error;
      }
    },
  };
}

if (
  typeof require !== "undefined" &&
  typeof module !== "undefined" &&
  require.main === module
) {
  void import("./main");
}
