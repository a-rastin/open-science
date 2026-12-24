import {
  DomainError,
  createPricing,
  type Order,
  type Pricing,
} from "../ordering/index";

export type RevisionStatus = "submitted" | "confirmed" | "fulfilled" | "withdrawn";
export type RevisionChargeKind = "free" | "fee";

export interface RevisionDocument {
  fileId: string;
  fileUniqueId: string;
  fileName: string;
  fileSize: number;
}

export interface RevisionContentInput {
  text?: string | null;
  docx?: RevisionDocument | null;
}

export interface RevisionRequest {
  id: string;
  orderId: string;
  status: RevisionStatus;
  contentText: string | null;
  docxFileId: string | null;
  docxFileUniqueId: string | null;
  docxFileName: string | null;
  docxFileSize: number | null;
  docxUpdatedAt: Date | null;
  feeRequired: boolean;
  feeStars: number | null;
  feeVersion: number | null;
  chargeKind: RevisionChargeKind | null;
  confirmedAt: Date | null;
  fulfilledAt: Date | null;
  withdrawnAt: Date | null;
  turnaroundDeadlineAt: Date | null;
  deadlineMissedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RevisionEntitlement {
  orderId: string;
  freeRevisionSpentAt: Date | null;
  createdAt: Date;
}

export interface RevisionsRepository {
  insert(request: RevisionRequest): Promise<void>;
  update(request: RevisionRequest): Promise<void>;
  updateIfStatus(request: RevisionRequest, expectedStatus: RevisionStatus): Promise<boolean>;
  getById(id: string): Promise<RevisionRequest | null>;
  lockById?(id: string): Promise<RevisionRequest | null>;
  findActiveForOrder(orderId: string): Promise<RevisionRequest | null>;
  lockActiveForOrder?(orderId: string): Promise<RevisionRequest | null>;
  listByOrder(orderId: string): Promise<RevisionRequest[]>;
  listAll(): Promise<RevisionRequest[]>;
  getEntitlement(orderId: string): Promise<RevisionEntitlement | null>;
  insertEntitlement(entitlement: RevisionEntitlement): Promise<void>;
  spendEntitlement(orderId: string, spentAt: Date): Promise<boolean>;
}

export interface RevisionsOrders {
  get(orderId: string): Promise<Order | null>;
}

export interface RevisionsDeliverables {
  firstDeliveredAt(orderId: string): Promise<Date | null>;
}

export interface RevisionsDependencies {
  repository: RevisionsRepository;
  orders: RevisionsOrders;
  deliverables: RevisionsDeliverables;
  pricing?: Pricing;
  payments?: unknown;
  clock: { now(): Date };
  idSource: { next(): string };
}

export interface Revisions {
  submit(orderId: string, content: RevisionContentInput): Promise<RevisionRequest>;
  updateContent(id: string, content: RevisionContentInput): Promise<RevisionRequest>;
  withdraw(id: string): Promise<RevisionRequest>;
  markFeeRequired(id: string): Promise<RevisionRequest>;
  confirmFree(id: string): Promise<RevisionRequest | null>;
  confirmFee(id: string): Promise<RevisionRequest>;
  markDeadlineMissed(id: string): Promise<RevisionRequest | null>;
  fulfil(id: string): Promise<RevisionRequest>;
  get(id: string): Promise<RevisionRequest | null>;
  findActiveForOrder(orderId: string): Promise<RevisionRequest | null>;
  listByOrder(orderId: string): Promise<RevisionRequest[]>;
  listForDashboard(): Promise<RevisionRequest[]>;
}

export const REVISION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const REVISION_TURNAROUND_MS = 4 * 24 * 60 * 60 * 1000;
export const MAX_REVISION_TEXT_LENGTH = 4096;

const EMPTY_CONTENT_MESSAGE =
  "درخواست بازنگری نمی‌تواند خالی باشد؛ لطفاً متن یا فایل docx بفرستید.";
const TEXT_TOO_LONG_MESSAGE =
  "متن درخواست بازنگری بیش از ۴۰۹۶ کاراکتر است؛ لطفاً آن را در قالب فایل docx بفرستید.";
const DOCX_INVALID_MESSAGE = "فایل بازنگری باید یک فایل docx غیرخالی باشد.";
const REVISION_ACTIVE_EXISTS_MESSAGE = "برای این سفارش یک درخواست بازنگری فعال وجود دارد.";
const REVISION_NOT_EDITABLE_MESSAGE =
  "فقط درخواست بازنگری در وضعیت ثبت‌شده قابل ویرایش یا پس گرفتن است.";
const ORDER_NOT_DELIVERED_MESSAGE = "درخواست بازنگری فقط برای سفارش تحویل‌شده امکان‌پذیر است.";
const ORDER_NOT_FOUND_MESSAGE = "سفارش یافت نشد.";
const REVISION_NOT_FOUND_MESSAGE = "درخواست بازنگری یافت نشد.";
const REVISION_NOT_CONFIRMABLE_MESSAGE =
  "این درخواست بازنگری در وضعیت فعلی قابل تأیید نیست.";

interface NormalizedContent {
  text: string | null;
  docx: RevisionDocument | null;
}

function validateDocument(docx: RevisionDocument): RevisionDocument {
  const fileName = typeof docx.fileName === "string" ? docx.fileName : "";
  if (
    fileName.trim() === "" ||
    !fileName.toLowerCase().endsWith(".docx") ||
    typeof docx.fileId !== "string" ||
    docx.fileId.length === 0 ||
    typeof docx.fileUniqueId !== "string" ||
    docx.fileUniqueId.length === 0 ||
    typeof docx.fileSize !== "number" ||
    !Number.isFinite(docx.fileSize) ||
    docx.fileSize <= 0
  ) {
    throw new DomainError("DOCX_INVALID", DOCX_INVALID_MESSAGE);
  }
  return {
    fileId: docx.fileId,
    fileUniqueId: docx.fileUniqueId,
    fileName,
    fileSize: docx.fileSize,
  };
}

function normalizeText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  if (value.trim() === "") return null;
  if (value.length > MAX_REVISION_TEXT_LENGTH) {
    throw new DomainError("INVALID_INPUT", TEXT_TOO_LONG_MESSAGE);
  }
  return value;
}

function normalizeContent(input: RevisionContentInput): NormalizedContent {
  const text = normalizeText(input.text);
  const docx = input.docx ? validateDocument(input.docx) : null;
  if (text === null && docx === null) {
    throw new DomainError("INVALID_INPUT", EMPTY_CONTENT_MESSAGE);
  }
  return { text, docx };
}

export function createRevisions({
  repository,
  orders,
  deliverables,
  pricing = createPricing(),
  clock,
  idSource,
}: RevisionsDependencies): Revisions {
  async function assessFee(): Promise<{ feeStars: number; feeVersion: number }> {
    return pricing.assessRevisionFee();
  }

  async function getLockedRequest(id: string): Promise<RevisionRequest | null> {
    if (typeof repository.lockById === "function") {
      return repository.lockById(id);
    }
    return repository.getById(id);
  }

  async function getActiveForUpdate(orderId: string): Promise<RevisionRequest | null> {
    if (typeof repository.lockActiveForOrder === "function") {
      return repository.lockActiveForOrder(orderId);
    }
    return repository.findActiveForOrder(orderId);
  }

  async function requireDeliveredOrder(orderId: string): Promise<Order> {
    const order = await orders.get(orderId);
    if (!order) {
      throw new DomainError("ORDER_NOT_FOUND", ORDER_NOT_FOUND_MESSAGE);
    }
    if (order.state !== "delivered") {
      throw new DomainError("INVALID_STATE_TRANSITION", ORDER_NOT_DELIVERED_MESSAGE);
    }
    return order;
  }

  async function feeRequiredAt(orderId: string, now: Date): Promise<boolean> {
    const firstDeliveredAt = await deliverables.firstDeliveredAt(orderId);
    if (!firstDeliveredAt) return true;
    const windowEnd = new Date(firstDeliveredAt.getTime() + REVISION_WINDOW_MS);
    if (now.getTime() > windowEnd.getTime()) return true;
    const entitlement = await repository.getEntitlement(orderId);
    return entitlement !== null && entitlement.freeRevisionSpentAt !== null;
  }

  async function ensureEntitlement(orderId: string, now: Date): Promise<void> {
    const existing = await repository.getEntitlement(orderId);
    if (existing) return;
    try {
      await repository.insertEntitlement({
        orderId,
        freeRevisionSpentAt: null,
        createdAt: now,
      });
    } catch (error) {
      const current = await repository.getEntitlement(orderId);
      if (!current) throw error;
    }
  }

  return {
    async submit(orderId, content) {
      const normalized = normalizeContent(content);
      await requireDeliveredOrder(orderId);
      const active = await getActiveForUpdate(orderId);
      if (active) {
        throw new DomainError("REVISION_ACTIVE_EXISTS", REVISION_ACTIVE_EXISTS_MESSAGE);
      }

      const now = clock.now();
      const feeRequired = await feeRequiredAt(orderId, now);
      const fee = feeRequired
        ? await assessFee()
        : { feeStars: null, feeVersion: null };
      const request: RevisionRequest = {
        id: idSource.next(),
        orderId,
        status: "submitted",
        contentText: normalized.text,
        docxFileId: normalized.docx?.fileId ?? null,
        docxFileUniqueId: normalized.docx?.fileUniqueId ?? null,
        docxFileName: normalized.docx?.fileName ?? null,
        docxFileSize: normalized.docx?.fileSize ?? null,
        docxUpdatedAt: normalized.docx ? now : null,
        feeRequired,
        feeStars: fee.feeStars,
        feeVersion: fee.feeVersion,
        chargeKind: null,
        confirmedAt: null,
        fulfilledAt: null,
        withdrawnAt: null,
        turnaroundDeadlineAt: null,
        deadlineMissedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await repository.insert(request);
      await ensureEntitlement(orderId, now);
      return request;
    },

    async updateContent(id, content) {
      const existing = await getLockedRequest(id);
      if (!existing) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_NOT_FOUND_MESSAGE);
      }
      await requireDeliveredOrder(existing.orderId);
      if (existing.status !== "submitted") {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_EDITABLE_MESSAGE);
      }

      const now = clock.now();
      const nextText = Object.hasOwn(content, "text")
        ? normalizeText(content.text)
        : existing.contentText;

      let nextDocx = {
        fileId: existing.docxFileId,
        fileUniqueId: existing.docxFileUniqueId,
        fileName: existing.docxFileName,
        fileSize: existing.docxFileSize,
      };
      let docxUpdatedAt = existing.docxUpdatedAt;
      if (Object.hasOwn(content, "docx")) {
        if (content.docx === null || content.docx === undefined) {
          nextDocx = { fileId: null, fileUniqueId: null, fileName: null, fileSize: null };
          docxUpdatedAt = null;
        } else {
          const docx = validateDocument(content.docx);
          nextDocx = {
            fileId: docx.fileId,
            fileUniqueId: docx.fileUniqueId,
            fileName: docx.fileName,
            fileSize: docx.fileSize,
          };
          docxUpdatedAt = now;
        }
      }

      if (nextText === null && nextDocx.fileId === null) {
        throw new DomainError("INVALID_INPUT", EMPTY_CONTENT_MESSAGE);
      }

      const updated: RevisionRequest = {
        ...existing,
        contentText: nextText,
        docxFileId: nextDocx.fileId,
        docxFileUniqueId: nextDocx.fileUniqueId,
        docxFileName: nextDocx.fileName,
        docxFileSize: nextDocx.fileSize,
        docxUpdatedAt,
        updatedAt: now,
      };
      const saved = await repository.updateIfStatus(updated, "submitted");
      if (!saved) {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_EDITABLE_MESSAGE);
      }
      return updated;
    },

    async withdraw(id) {
      const existing = await getLockedRequest(id);
      if (!existing) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_NOT_FOUND_MESSAGE);
      }
      await requireDeliveredOrder(existing.orderId);
      if (existing.status !== "submitted") {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_EDITABLE_MESSAGE);
      }

      const now = clock.now();
      const updated: RevisionRequest = {
        ...existing,
        status: "withdrawn",
        withdrawnAt: now,
        updatedAt: now,
      };
      const saved = await repository.updateIfStatus(updated, "submitted");
      if (!saved) {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_EDITABLE_MESSAGE);
      }
      return updated;
    },

    async markFeeRequired(id) {
      const existing = await getLockedRequest(id);
      if (!existing) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_NOT_FOUND_MESSAGE);
      }
      if (existing.status !== "submitted") {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_CONFIRMABLE_MESSAGE);
      }
      if (existing.feeRequired) return existing;
      const now = clock.now();
      const fee = await assessFee();
      const next: RevisionRequest = {
        ...existing,
        feeRequired: true,
        feeStars: fee.feeStars,
        feeVersion: fee.feeVersion,
        updatedAt: now,
      };
      const saved = await repository.updateIfStatus(next, "submitted");
      if (!saved) {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_CONFIRMABLE_MESSAGE);
      }
      return next;
    },

    async confirmFree(id) {
      const existing = await getLockedRequest(id);
      if (!existing) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_NOT_FOUND_MESSAGE);
      }
      if (existing.status !== "submitted") {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_CONFIRMABLE_MESSAGE);
      }
      if (existing.feeRequired) return null;
      const now = clock.now();
      if (await feeRequiredAt(existing.orderId, now)) return null;
      await ensureEntitlement(existing.orderId, now);
      const spent = await repository.spendEntitlement(existing.orderId, now);
      if (!spent) return null;
      const confirmed: RevisionRequest = {
        ...existing,
        status: "confirmed",
        chargeKind: "free",
        confirmedAt: now,
        turnaroundDeadlineAt: new Date(now.getTime() + REVISION_TURNAROUND_MS),
        updatedAt: now,
      };
      const saved = await repository.updateIfStatus(confirmed, "submitted");
      if (!saved) {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_CONFIRMABLE_MESSAGE);
      }
      return confirmed;
    },

    async confirmFee(id) {
      const existing = await getLockedRequest(id);
      if (!existing) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_NOT_FOUND_MESSAGE);
      }
      if (existing.status !== "submitted") {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_CONFIRMABLE_MESSAGE);
      }
      const now = clock.now();
      const fee =
        existing.feeRequired &&
        Number.isInteger(existing.feeStars) &&
        existing.feeStars! > 0 &&
        Number.isInteger(existing.feeVersion) &&
        existing.feeVersion! > 0
          ? { feeStars: existing.feeStars!, feeVersion: existing.feeVersion! }
          : await assessFee();
      const confirmed: RevisionRequest = {
        ...existing,
        status: "confirmed",
        feeRequired: true,
        feeStars: fee.feeStars,
        feeVersion: fee.feeVersion,
        chargeKind: "fee",
        confirmedAt: now,
        turnaroundDeadlineAt: new Date(now.getTime() + REVISION_TURNAROUND_MS),
        updatedAt: now,
      };
      const saved = await repository.updateIfStatus(confirmed, "submitted");
      if (!saved) {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_CONFIRMABLE_MESSAGE);
      }
      return confirmed;
    },

    async markDeadlineMissed(id) {
      const existing = await getLockedRequest(id);
      if (!existing) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_NOT_FOUND_MESSAGE);
      }
      const now = clock.now();
      if (
        existing.status !== "confirmed" ||
        existing.deadlineMissedAt !== null ||
        existing.turnaroundDeadlineAt === null ||
        now.getTime() < existing.turnaroundDeadlineAt.getTime()
      ) {
        return null;
      }
      const next: RevisionRequest = {
        ...existing,
        deadlineMissedAt: now,
        updatedAt: now,
      };
      const saved = await repository.updateIfStatus(next, "confirmed");
      return saved ? next : null;
    },

    async fulfil(id) {
      const existing = await getLockedRequest(id);
      if (!existing) {
        throw new DomainError("REVISION_NOT_FOUND", REVISION_NOT_FOUND_MESSAGE);
      }
      if (existing.status !== "confirmed") {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_EDITABLE_MESSAGE);
      }
      const now = clock.now();
      const fulfilled: RevisionRequest = {
        ...existing,
        status: "fulfilled",
        fulfilledAt: now,
        updatedAt: now,
      };
      const saved = await repository.updateIfStatus(fulfilled, "confirmed");
      if (!saved) {
        throw new DomainError("REVISION_NOT_EDITABLE", REVISION_NOT_EDITABLE_MESSAGE);
      }
      return fulfilled;
    },

    get(id) {
      return repository.getById(id);
    },

    findActiveForOrder(orderId) {
      return repository.findActiveForOrder(orderId);
    },

    listByOrder(orderId) {
      return repository.listByOrder(orderId);
    },

    async listForDashboard() {
      const requests = await repository.listAll();
      return requests.filter(
        (request) => request.status === "submitted" || request.status === "confirmed",
      );
    },
  };
}
