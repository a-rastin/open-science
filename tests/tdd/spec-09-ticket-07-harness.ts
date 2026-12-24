import { postForm } from "./spec-03-ticket-02-harness";
import {
  CUSTOMER_PHONE,
  SESSION_COOKIE,
  type Ticket06World,
} from "./spec-09-ticket-06-harness";

export * from "./spec-09-ticket-06-harness";

export function completeDraft(overrides: Record<string, any> = {}) {
  return {
    id: overrides.id,
    customerPhone: overrides.customerPhone ?? CUSTOMER_PHONE,
    service: "proposal_writing",
    state: "draft",
    declarationAcceptedAt: new Date("2026-06-01T08:00:00.000Z"),
    university: "دانشگاه علوم پزشکی تهران",
    degree: "phd",
    major: "مهندسی زیست‌پزشکی",
    title: "عنوان پایان‌نامه",
    rush: null,
    quoteVersion: null,
    totalStars: null,
    depositStars: null,
    finalPaymentStars: null,
    acceptedAt: null,
    deadlineAt: null,
    readyAt: null,
    deadlineMissedAt: null,
    cancelledAt: null,
    createdAt: new Date("2026-06-01T08:00:00.000Z"),
    updatedAt: new Date("2026-06-01T08:00:00.000Z"),
    studentName: "سارا احمدی",
    supervisorNames: "دکتر رضایی",
    advisorNames: null,
    advisorAnswered: true,
    ...overrides,
  };
}

export function armOrderLock(
  world: Ticket06World,
  hook: () => Promise<void>,
) {
  const repository = world.ordersRepository as any;
  const original = repository.lockById.bind(repository);
  let fired = false;
  repository.lockById = async (orderId: string) => {
    if (!fired) {
      fired = true;
      await hook();
    }
    return original(orderId);
  };
}

export function armConversationLock(
  world: Ticket06World,
  hook: (chatId: string) => Promise<void>,
) {
  world.conversations.onLock = hook;
}

export function armPointerShareLock(
  world: Ticket06World,
  hook: () => Promise<void>,
) {
  world.pricingRepository.onLockCurrentForShare = hook;
}

export async function acceptOrderViaDashboard(
  world: Ticket06World,
  login: { rawSessionToken: string; csrfToken: string },
  orderId: string,
) {
  return postForm(
    world.app as any,
    "/manager/orders/" + encodeURIComponent(orderId) + "/accept",
    { csrf_token: login.csrfToken },
    { cookie: SESSION_COOKIE + "=" + login.rawSessionToken },
  );
}

export function guardTelegramCallsOutsideTransactions(world: Ticket06World) {
  const violations: Array<{ method: string; input: any }> = [];
  const originalRun = world.uow.run;
  let activeTransactions = 0;
  world.uow.run = function (work: (scope: any) => Promise<any>) {
    return originalRun.call(world.uow, async (scope: any) => {
      activeTransactions += 1;
      try {
        return await work(scope);
      } finally {
        activeTransactions -= 1;
      }
    });
  };
  for (const method of ["createInvoiceLink", "sendMessage"] as const) {
    const original = (world.gateway as any)[method].bind(world.gateway);
    (world.gateway as any)[method] = async (input: any) => {
      if (activeTransactions > 0) {
        violations.push({ method, input });
        throw new Error(
          "Telegram " + method + " must not be called while holding locks",
        );
      }
      return original(input);
    };
  }
  return { violations };
}
