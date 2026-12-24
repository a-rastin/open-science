import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  DomainError,
  createOrders,
  createPricing,
  type Degree,
  type Major,
  type Order,
  type OrderState,
  type OrdersRepository,
  type PriceVersion,
  type PricingRepository,
} from "../../modules/ordering/index";
import {
  createPayments,
  type Invoice,
  type InvoicePurpose,
  type InvoiceTarget,
  type Payment,
  type PaymentsRepository,
  type RefundGateway,
} from "../../modules/payments/index";
import {
  createDeliverables,
  type DeliverableVersion,
  type DeliverablesGateway,
  type DeliverablesRepository,
  type TelegramFileRef,
} from "../../modules/deliverables/index";
import {
  createRevisions,
  type RevisionEntitlement,
  type RevisionRequest,
  type RevisionsRepository,
  type RevisionStatus,
} from "../../modules/revisions/index";
import {
  type LoginChallenge,
  type ManagerAuthRepository,
  type ManagerSession,
} from "../../modules/manager-console/index";
import type {
  Conversation,
  OperationsGateway,
  OperationsScope,
  UnitOfWork,
} from "../operations/index";
import type {
  JobSchedulerJob,
  JobSchedulerStore,
  MaintenanceCleanupRepository,
} from "../../modules/scheduling/index";

type Queryable = Pick<PoolClient, "query">;

const ORDER_COLUMNS =
  "id, customer_phone, service, state, declaration_accepted_at, university, degree, major, title, rush, quote_version, total_stars, deposit_stars, final_payment_stars, accepted_at, deadline_at, ready_at, deadline_missed_at, cancelled_at, created_at, updated_at";

const INVOICE_COLUMNS =
  "id, order_id, revision_request_id, purpose, amount_stars, payload, telegram_invoice_link, created_at";

const PAYMENT_COLUMNS =
  "id, order_id, revision_request_id, purpose, amount_stars, telegram_payment_charge_id, provider_payment_charge_id, telegram_user_id, paid_at, applied_at, refunded_at, created_at";

const DELIVERABLE_COLUMNS =
  "id, order_id, version, revision_request_id, file_name, telegram_chat_id, telegram_message_id, telegram_file_id, telegram_file_unique_id, file_size_bytes, uploaded_at, delivered_at";

const REVISION_COLUMNS =
  "id, order_id, status, content_text, docx_file_id, docx_file_unique_id, docx_file_name, docx_file_size, docx_updated_at, fee_required, fee_stars, fee_version, charge_kind, confirmed_at, fulfilled_at, withdrawn_at, turnaround_deadline_at, deadline_missed_at, created_at, updated_at";

const PRICE_VERSION_COLUMNS =
  "version, professional_base, clinical_base, subspecialty_base, phd_base, masters_base, subspecialty_enabled, clinical_enabled, professional_enabled, phd_enabled, masters_enabled, rush_surcharge, revision_fee, published_at, manager_chat_id, form_id";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function looksLikeUuid(value: string): boolean {
  return UUID_RE.test(value);
}

function dateOrNull(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateRequired(value: unknown, fallback?: Date): Date {
  return dateOrNull(value) ?? fallback ?? new Date(0);
}

function integer(value: unknown): number {
  return typeof value === "number" ? value : Number(value);
}

function booleanOrNull(value: unknown): boolean | null {
  return value === null || value === undefined ? null : Boolean(value);
}

function pgErrorCode(error: unknown): string | undefined {
  return error && typeof error === "object"
    ? (error as { code?: string }).code
    : undefined;
}

function pgConstraint(error: unknown): string | undefined {
  return error && typeof error === "object"
    ? (error as { constraint?: string }).constraint
    : undefined;
}

function mapOrder(row: any): Order {
  const createdAt = dateRequired(row.created_at);
  return {
    id: String(row.id),
    customerPhone: String(row.customer_phone),
    service: row.service,
    state: row.state as OrderState,
    declarationAcceptedAt: dateOrNull(row.declaration_accepted_at) ?? createdAt,
    university: row.university ?? null,
    degree: (row.degree ?? null) as Degree | null,
    major: (row.major ?? null) as Major | null,
    title: row.title ?? null,
    rush: booleanOrNull(row.rush),
    quoteVersion:
      row.quote_version === null || row.quote_version === undefined
        ? null
        : integer(row.quote_version),
    totalStars: row.total_stars === null ? null : integer(row.total_stars),
    depositStars: row.deposit_stars === null ? null : integer(row.deposit_stars),
    finalPaymentStars:
      row.final_payment_stars === null ? null : integer(row.final_payment_stars),
    acceptedAt: dateOrNull(row.accepted_at),
    deadlineAt: dateOrNull(row.deadline_at),
    readyAt: dateOrNull(row.ready_at),
    deadlineMissedAt: dateOrNull(row.deadline_missed_at),
    cancelledAt: dateOrNull(row.cancelled_at),
    createdAt,
    updatedAt: dateRequired(row.updated_at, createdAt),
  };
}

function mapInvoice(row: any): Invoice {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    revisionRequestId: row.revision_request_id ? String(row.revision_request_id) : null,
    purpose: row.purpose as InvoicePurpose,
    amountStars: integer(row.amount_stars),
    payload: String(row.payload),
    telegramInvoiceLink: String(row.telegram_invoice_link),
    createdAt: dateRequired(row.created_at),
  };
}

function mapPayment(row: any): Payment {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    revisionRequestId: row.revision_request_id ? String(row.revision_request_id) : null,
    purpose: row.purpose as InvoicePurpose,
    amountStars: integer(row.amount_stars),
    telegramPaymentChargeId: String(row.telegram_payment_charge_id),
    providerPaymentChargeId: String(row.provider_payment_charge_id ?? ""),
    telegramUserId: String(row.telegram_user_id),
    paidAt: dateRequired(row.paid_at),
    appliedAt: dateOrNull(row.applied_at),
    refundedAt: dateOrNull(row.refunded_at),
    createdAt: dateRequired(row.created_at),
  };
}

function mapDeliverable(row: any): DeliverableVersion {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    version: integer(row.version),
    revisionRequestId: row.revision_request_id ? String(row.revision_request_id) : null,
    fileName: String(row.file_name),
    telegramChatId: String(row.telegram_chat_id),
    telegramMessageId: integer(row.telegram_message_id),
    telegramFileId: String(row.telegram_file_id),
    telegramFileUniqueId: String(row.telegram_file_unique_id),
    fileSizeBytes: integer(row.file_size_bytes),
    uploadedAt: dateRequired(row.uploaded_at),
    deliveredAt: dateOrNull(row.delivered_at),
  };
}

function mapRevision(row: any): RevisionRequest {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    status: row.status as RevisionStatus,
    contentText: row.content_text ?? null,
    docxFileId: row.docx_file_id ?? null,
    docxFileUniqueId: row.docx_file_unique_id ?? null,
    docxFileName: row.docx_file_name ?? null,
    docxFileSize:
      row.docx_file_size === null || row.docx_file_size === undefined
        ? null
        : integer(row.docx_file_size),
    docxUpdatedAt: dateOrNull(row.docx_updated_at),
    feeRequired: Boolean(row.fee_required),
    feeStars:
      row.fee_stars === null || row.fee_stars === undefined
        ? null
        : integer(row.fee_stars),
    feeVersion:
      row.fee_version === null || row.fee_version === undefined
        ? null
        : integer(row.fee_version),
    chargeKind: row.charge_kind ?? null,
    confirmedAt: dateOrNull(row.confirmed_at),
    fulfilledAt: dateOrNull(row.fulfilled_at),
    withdrawnAt: dateOrNull(row.withdrawn_at),
    turnaroundDeadlineAt: dateOrNull(row.turnaround_deadline_at),
    deadlineMissedAt: dateOrNull(row.deadline_missed_at),
    createdAt: dateRequired(row.created_at),
    updatedAt: dateRequired(row.updated_at),
  };
}

function orderInsertValues(order: Order): unknown[] {
  return [
    order.id,
    order.customerPhone,
    order.service,
    order.state,
    order.declarationAcceptedAt,
    order.university,
    order.degree,
    order.major,
    order.title,
    order.rush,
    order.quoteVersion ?? null,
    order.totalStars,
    order.depositStars,
    order.finalPaymentStars,
    order.acceptedAt,
    order.deadlineAt,
    order.readyAt,
    order.deadlineMissedAt,
    order.cancelledAt,
    order.createdAt,
    order.updatedAt,
  ];
}

function mapPriceVersion(row: any): PriceVersion {
  const mapped: PriceVersion = {
    version: integer(row.version),
    professionalBase: integer(row.professional_base),
    clinicalBase: integer(row.clinical_base),
    rushSurcharge: integer(row.rush_surcharge),
    revisionFee: integer(row.revision_fee),
    publishedAt: dateRequired(row.published_at),
    managerChatId:
      row.manager_chat_id === null || row.manager_chat_id === undefined
        ? null
        : String(row.manager_chat_id),
    formId:
      row.form_id === null || row.form_id === undefined
        ? null
        : String(row.form_id),
  };
  if (row.subspecialty_base !== null && row.subspecialty_base !== undefined) {
    mapped.subspecialtyBase = integer(row.subspecialty_base);
  }
  if (row.phd_base !== null && row.phd_base !== undefined) {
    mapped.phdBase = integer(row.phd_base);
  }
  if (row.masters_base !== null && row.masters_base !== undefined) {
    mapped.mastersBase = integer(row.masters_base);
  }
  if (
    row.subspecialty_enabled !== null &&
    row.subspecialty_enabled !== undefined
  ) {
    mapped.subspecialtyEnabled = Boolean(row.subspecialty_enabled);
  }
  if (row.clinical_enabled !== null && row.clinical_enabled !== undefined) {
    mapped.clinicalEnabled = Boolean(row.clinical_enabled);
  }
  if (
    row.professional_enabled !== null &&
    row.professional_enabled !== undefined
  ) {
    mapped.professionalEnabled = Boolean(row.professional_enabled);
  }
  if (row.phd_enabled !== null && row.phd_enabled !== undefined) {
    mapped.phdEnabled = Boolean(row.phd_enabled);
  }
  if (row.masters_enabled !== null && row.masters_enabled !== undefined) {
    mapped.mastersEnabled = Boolean(row.masters_enabled);
  }
  return mapped;
}

export function createPricingRepository(
  db: Queryable,
  transaction?: <T>(
    work: (repository: PricingRepository) => Promise<T>,
  ) => Promise<T>,
): PricingRepository {
  const repository: PricingRepository = {
    async getCurrent() {
      const result = await db.query(
        `SELECT ${PRICE_VERSION_COLUMNS
          .split(", ")
          .map((column) => `v.${column}`)
          .join(", ")} FROM price_versions v JOIN price_current c ON c.version = v.version WHERE c.singleton = TRUE LIMIT 1`,
      );
      return result.rows[0] ? mapPriceVersion(result.rows[0]) : null;
    },
    async getVersion(version) {
      if (!Number.isInteger(version) || version <= 0) return null;
      const result = await db.query(
        `SELECT ${PRICE_VERSION_COLUMNS} FROM price_versions WHERE version=$1`,
        [version],
      );
      return result.rows[0] ? mapPriceVersion(result.rows[0]) : null;
    },
    async lockCurrentForUpdate() {
      const pointer = await db.query(
        "SELECT version FROM price_current WHERE singleton = TRUE FOR UPDATE",
      );
      if (!pointer.rows[0]) return null;
      const result = await db.query(
        `SELECT ${PRICE_VERSION_COLUMNS} FROM price_versions WHERE version=$1`,
        [pointer.rows[0].version],
      );
      return result.rows[0] ? mapPriceVersion(result.rows[0]) : null;
    },
    async lockCurrentForShare() {
      const pointer = await db.query(
        "SELECT version FROM price_current WHERE singleton = TRUE FOR SHARE",
      );
      if (!pointer.rows[0]) return null;
      const result = await db.query(
        `SELECT ${PRICE_VERSION_COLUMNS} FROM price_versions WHERE version=$1`,
        [pointer.rows[0].version],
      );
      return result.rows[0] ? mapPriceVersion(result.rows[0]) : null;
    },
    async findByFormId(formId) {
      if (!looksLikeUuid(formId)) return null;
      const result = await db.query(
        `SELECT ${PRICE_VERSION_COLUMNS} FROM price_versions WHERE form_id=$1`,
        [formId],
      );
      return result.rows[0] ? mapPriceVersion(result.rows[0]) : null;
    },
    async listVersions() {
      const result = await db.query(
        `SELECT ${PRICE_VERSION_COLUMNS} FROM price_versions ORDER BY version DESC`,
      );
      return result.rows.map(mapPriceVersion);
    },
    async commitPublication(version) {
      await db.query(
        `WITH inserted AS (
          INSERT INTO price_versions (
            version, professional_base, clinical_base,
            subspecialty_base, phd_base, masters_base,
            subspecialty_enabled, clinical_enabled, professional_enabled, phd_enabled, masters_enabled,
            rush_surcharge, revision_fee,
            published_at, manager_chat_id, form_id
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
          RETURNING version
        )
        UPDATE price_current SET version = (SELECT version FROM inserted) WHERE singleton = TRUE`,
        [
          version.version,
          version.professionalBase,
          version.clinicalBase,
          version.subspecialtyBase ?? null,
          version.phdBase ?? null,
          version.mastersBase ?? null,
          version.subspecialtyEnabled ?? null,
          version.clinicalEnabled ?? null,
          version.professionalEnabled ?? null,
          version.phdEnabled ?? null,
          version.mastersEnabled ?? null,
          version.rushSurcharge,
          version.revisionFee,
          version.publishedAt,
          version.managerChatId,
          version.formId,
        ],
      );
    },
  };
  if (transaction) repository.transaction = transaction;
  return repository;
}

function mapActiveSlotError(error: unknown): never {
  if (
    pgErrorCode(error) === "23505" &&
    pgConstraint(error) === "orders_active_customer_slot_unique"
  ) {
    throw new DomainError(
      "ORDER_ACTIVE_EXISTS",
      "سفارش فعال دیگری برای این مشتری وجود دارد.",
    );
  }
  throw error;
}

function mapRevisionActiveError(error: unknown): never {
  if (
    pgErrorCode(error) === "23505" &&
    pgConstraint(error) === "revision_requests_active_order_unique"
  ) {
    throw new DomainError(
      "REVISION_ACTIVE_EXISTS",
      "برای این سفارش یک درخواست بازنگری فعال وجود دارد.",
    );
  }
  throw error;
}

export function createOrdersRepository(db: Queryable): OrdersRepository {
  return {
    async insert(order) {
      try {
        await db.query(
          `INSERT INTO orders (${ORDER_COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
          orderInsertValues(order),
        );
      } catch (error) {
        mapActiveSlotError(error);
      }
    },

    async update(order) {
      try {
        await db.query(
          `UPDATE orders SET customer_phone=$2, service=$3, state=$4, declaration_accepted_at=$5, university=$6, degree=$7, major=$8, title=$9, rush=$10, quote_version=$11, total_stars=$12, deposit_stars=$13, final_payment_stars=$14, accepted_at=$15, deadline_at=$16, ready_at=$17, deadline_missed_at=$18, cancelled_at=$19, created_at=$20, updated_at=$21 WHERE id=$1`,
          orderInsertValues(order),
        );
      } catch (error) {
        mapActiveSlotError(error);
      }
    },

    async updateIfState(order, expectedState) {
      try {
        const result = await db.query(
          `UPDATE orders SET customer_phone=$2, service=$3, state=$4, declaration_accepted_at=$5, university=$6, degree=$7, major=$8, title=$9, rush=$10, quote_version=$11, total_stars=$12, deposit_stars=$13, final_payment_stars=$14, accepted_at=$15, deadline_at=$16, ready_at=$17, deadline_missed_at=$18, cancelled_at=$19, created_at=$20, updated_at=$21 WHERE id=$1 AND state=$22 RETURNING id`,
          [...orderInsertValues(order), expectedState],
        );
        return (result.rowCount ?? 0) > 0;
      } catch (error) {
        mapActiveSlotError(error);
      }
    },

    async getById(orderId) {
      if (!looksLikeUuid(orderId)) return null;
      const result = await db.query(
        `SELECT ${ORDER_COLUMNS} FROM orders WHERE id=$1`,
        [orderId],
      );
      return result.rows[0] ? mapOrder(result.rows[0]) : null;
    },

    async lockById(orderId) {
      if (!looksLikeUuid(orderId)) return null;
      const result = await db.query(
        `SELECT ${ORDER_COLUMNS} FROM orders WHERE id=$1 FOR UPDATE`,
        [orderId],
      );
      return result.rows[0] ? mapOrder(result.rows[0]) : null;
    },

    async listAll() {
      const result = await db.query(
        `SELECT ${ORDER_COLUMNS} FROM orders ORDER BY created_at DESC, id DESC`,
      );
      return result.rows.map(mapOrder);
    },

    async listByCustomer(customerPhone) {
      const result = await db.query(
        `SELECT ${ORDER_COLUMNS} FROM orders WHERE customer_phone=$1 ORDER BY created_at DESC, id DESC`,
        [customerPhone],
      );
      return result.rows.map(mapOrder);
    },

    async findActiveByCustomer(customerPhone) {
      const result = await db.query(
        `SELECT ${ORDER_COLUMNS} FROM orders WHERE customer_phone=$1 AND state IN ('draft','awaiting_acceptance','in_progress','awaiting_final_payment') LIMIT 1`,
        [customerPhone],
      );
      return result.rows[0] ? mapOrder(result.rows[0]) : null;
    },
  };
}

function invoiceParams(invoice: Invoice): unknown[] {
  return [
    invoice.id,
    invoice.orderId,
    invoice.revisionRequestId,
    invoice.purpose,
    invoice.amountStars,
    invoice.payload,
    invoice.telegramInvoiceLink,
    invoice.createdAt,
  ];
}

function paymentParams(payment: Payment): unknown[] {
  return [
    payment.id,
    payment.orderId,
    payment.revisionRequestId,
    payment.purpose,
    payment.amountStars,
    payment.telegramPaymentChargeId,
    payment.providerPaymentChargeId,
    payment.telegramUserId,
    payment.paidAt,
    payment.appliedAt,
    payment.refundedAt,
    payment.createdAt,
  ];
}

export function createPaymentsRepository(db: Queryable): PaymentsRepository {
  async function targetCondition(target: InvoiceTarget, offset: number): Promise<{
    sql: string;
    params: unknown[];
  }> {
    const revisionId = target.revisionRequestId ?? null;
    return {
      sql: `order_id=$${offset} AND purpose=$${offset + 1} AND (($${offset + 2}::uuid IS NULL AND revision_request_id IS NULL) OR revision_request_id=$${offset + 2}::uuid)`,
      params: [target.orderId, target.purpose, revisionId],
    };
  }

  return {
    async insertInvoice(invoice) {
      await db.query(
        `INSERT INTO invoices (${INVOICE_COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        invoiceParams(invoice),
      );
    },

    async insertInvoiceOrGetExisting(invoice) {
      const inserted = await db.query(
        `INSERT INTO invoices (${INVOICE_COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT DO NOTHING RETURNING ${INVOICE_COLUMNS}`,
        invoiceParams(invoice),
      );
      if (inserted.rows[0]) {
        return { inserted: true, invoice: mapInvoice(inserted.rows[0]) };
      }
      const condition = await targetCondition(
        {
          orderId: invoice.orderId,
          purpose: invoice.purpose,
          revisionRequestId: invoice.revisionRequestId,
        },
        1,
      );
      const existing = await db.query(
        `SELECT ${INVOICE_COLUMNS} FROM invoices WHERE ${condition.sql} LIMIT 1`,
        condition.params,
      );
      const row =
        existing.rows[0] ??
        (
          await db.query(
            `SELECT ${INVOICE_COLUMNS} FROM invoices WHERE payload=$1 LIMIT 1`,
            [invoice.payload],
          )
        ).rows[0];
      if (!row) throw new Error("Invoice insert conflict could not be resolved");
      return { inserted: false, invoice: mapInvoice(row) };
    },

    async getInvoiceForTarget(target) {
      const condition = await targetCondition(target, 1);
      const result = await db.query(
        `SELECT ${INVOICE_COLUMNS} FROM invoices WHERE ${condition.sql} LIMIT 1`,
        condition.params,
      );
      return result.rows[0] ? mapInvoice(result.rows[0]) : null;
    },

    async findInvoiceForTargetForUpdate(target) {
      const condition = await targetCondition(target, 1);
      const result = await db.query(
        `SELECT ${INVOICE_COLUMNS} FROM invoices WHERE ${condition.sql} LIMIT 1 FOR UPDATE`,
        condition.params,
      );
      return result.rows[0] ? mapInvoice(result.rows[0]) : null;
    },

    async findInvoiceByPayload(payload) {
      const result = await db.query(
        `SELECT ${INVOICE_COLUMNS} FROM invoices WHERE payload=$1 LIMIT 1`,
        [payload],
      );
      return result.rows[0] ? mapInvoice(result.rows[0]) : null;
    },

    async insertPayment(payment) {
      await db.query(
        `INSERT INTO payments (${PAYMENT_COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        paymentParams(payment),
      );
    },

    async updatePayment(payment) {
      await db.query(
        `UPDATE payments SET order_id=$2, revision_request_id=$3, purpose=$4, amount_stars=$5, telegram_payment_charge_id=$6, provider_payment_charge_id=$7, telegram_user_id=$8, paid_at=$9, applied_at=$10, refunded_at=$11, created_at=$12 WHERE id=$1`,
        paymentParams(payment),
      );
    },

    async getPaymentById(paymentId) {
      if (!looksLikeUuid(paymentId)) return null;
      const result = await db.query(
        `SELECT ${PAYMENT_COLUMNS} FROM payments WHERE id=$1`,
        [paymentId],
      );
      return result.rows[0] ? mapPayment(result.rows[0]) : null;
    },

    async findPaymentByChargeId(chargeId) {
      const result = await db.query(
        `SELECT ${PAYMENT_COLUMNS} FROM payments WHERE telegram_payment_charge_id=$1 LIMIT 1`,
        [chargeId],
      );
      return result.rows[0] ? mapPayment(result.rows[0]) : null;
    },

    async listPaymentsByOrder(orderId) {
      if (!looksLikeUuid(orderId)) return [];
      const result = await db.query(
        `SELECT ${PAYMENT_COLUMNS} FROM payments WHERE order_id=$1 ORDER BY paid_at DESC, created_at DESC`,
        [orderId],
      );
      return result.rows.map(mapPayment);
    },

    async findApplied(target) {
      const condition = await targetCondition(target, 1);
      const result = await db.query(
        `SELECT ${PAYMENT_COLUMNS} FROM payments WHERE ${condition.sql} AND applied_at IS NOT NULL AND refunded_at IS NULL ORDER BY applied_at DESC LIMIT 1`,
        condition.params,
      );
      return result.rows[0] ? mapPayment(result.rows[0]) : null;
    },
  };
}

function deliverableParams(version: DeliverableVersion): unknown[] {
  return [
    version.id,
    version.orderId,
    version.version,
    version.revisionRequestId,
    version.fileName,
    version.telegramChatId,
    version.telegramMessageId,
    version.telegramFileId,
    version.telegramFileUniqueId,
    version.fileSizeBytes,
    version.uploadedAt,
    version.deliveredAt,
  ];
}

export function createDeliverablesRepository(
  db: Queryable,
): DeliverablesRepository {
  return {
    async insert(version) {
      await db.query(
        `INSERT INTO deliverables (${DELIVERABLE_COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        deliverableParams(version),
      );
    },

    async update(version) {
      await db.query(
        `UPDATE deliverables SET order_id=$2, version=$3, revision_request_id=$4, file_name=$5, telegram_chat_id=$6, telegram_message_id=$7, telegram_file_id=$8, telegram_file_unique_id=$9, file_size_bytes=$10, uploaded_at=$11, delivered_at=$12 WHERE id=$1`,
        deliverableParams(version),
      );
    },

    async getById(id) {
      if (!looksLikeUuid(id)) return null;
      const result = await db.query(
        `SELECT ${DELIVERABLE_COLUMNS} FROM deliverables WHERE id=$1`,
        [id],
      );
      return result.rows[0] ? mapDeliverable(result.rows[0]) : null;
    },

    async listByOrder(orderId) {
      if (!looksLikeUuid(orderId)) return [];
      const result = await db.query(
        `SELECT ${DELIVERABLE_COLUMNS} FROM deliverables WHERE order_id=$1 ORDER BY version ASC`,
        [orderId],
      );
      return result.rows.map(mapDeliverable);
    },
  };
}

function revisionParams(request: RevisionRequest): unknown[] {
  return [
    request.id,
    request.orderId,
    request.status,
    request.contentText,
    request.docxFileId,
    request.docxFileUniqueId,
    request.docxFileName,
    request.docxFileSize,
    request.docxUpdatedAt,
    request.feeRequired,
    request.feeStars,
    request.feeVersion,
    request.chargeKind,
    request.confirmedAt,
    request.fulfilledAt,
    request.withdrawnAt,
    request.turnaroundDeadlineAt,
    request.deadlineMissedAt,
    request.createdAt,
    request.updatedAt,
  ];
}

function mapEntitlement(row: any): RevisionEntitlement {
  return {
    orderId: String(row.order_id),
    freeRevisionSpentAt: dateOrNull(row.free_revision_spent_at),
    createdAt: dateRequired(row.created_at),
  };
}

export function createRevisionsRepository(db: Queryable): RevisionsRepository {
  const updateSql = `UPDATE revision_requests SET order_id=$2, status=$3, content_text=$4, docx_file_id=$5, docx_file_unique_id=$6, docx_file_name=$7, docx_file_size=$8, docx_updated_at=$9, fee_required=$10, fee_stars=$11, fee_version=$12, charge_kind=$13, confirmed_at=$14, fulfilled_at=$15, withdrawn_at=$16, turnaround_deadline_at=$17, deadline_missed_at=$18, created_at=$19, updated_at=$20`;
  return {
    async insert(request) {
      try {
        await db.query(
          `INSERT INTO revision_requests (${REVISION_COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
          revisionParams(request),
        );
      } catch (error) {
        mapRevisionActiveError(error);
      }
    },

    async update(request) {
      try {
        await db.query(`${updateSql} WHERE id=$1`, revisionParams(request));
      } catch (error) {
        mapRevisionActiveError(error);
      }
    },

    async updateIfStatus(request, expectedStatus) {
      try {
        const result = await db.query(
          `${updateSql} WHERE id=$1 AND status=$21 RETURNING id`,
          [...revisionParams(request), expectedStatus],
        );
        return (result.rowCount ?? 0) > 0;
      } catch (error) {
        mapRevisionActiveError(error);
      }
    },

    async getById(id) {
      if (!looksLikeUuid(id)) return null;
      const result = await db.query(
        `SELECT ${REVISION_COLUMNS} FROM revision_requests WHERE id=$1`,
        [id],
      );
      return result.rows[0] ? mapRevision(result.rows[0]) : null;
    },

    async lockById(id) {
      if (!looksLikeUuid(id)) return null;
      const result = await db.query(
        `SELECT ${REVISION_COLUMNS} FROM revision_requests WHERE id=$1 FOR UPDATE`,
        [id],
      );
      return result.rows[0] ? mapRevision(result.rows[0]) : null;
    },

    async findActiveForOrder(orderId) {
      if (!looksLikeUuid(orderId)) return null;
      const result = await db.query(
        `SELECT ${REVISION_COLUMNS} FROM revision_requests WHERE order_id=$1 AND status IN ('submitted','confirmed') LIMIT 1`,
        [orderId],
      );
      return result.rows[0] ? mapRevision(result.rows[0]) : null;
    },

    async lockActiveForOrder(orderId) {
      if (!looksLikeUuid(orderId)) return null;
      const result = await db.query(
        `SELECT ${REVISION_COLUMNS} FROM revision_requests WHERE order_id=$1 AND status IN ('submitted','confirmed') LIMIT 1 FOR UPDATE`,
        [orderId],
      );
      return result.rows[0] ? mapRevision(result.rows[0]) : null;
    },

    async listByOrder(orderId) {
      if (!looksLikeUuid(orderId)) return [];
      const result = await db.query(
        `SELECT ${REVISION_COLUMNS} FROM revision_requests WHERE order_id=$1 ORDER BY created_at ASC, id ASC`,
        [orderId],
      );
      return result.rows.map(mapRevision);
    },

    async listAll() {
      const result = await db.query(
        `SELECT ${REVISION_COLUMNS} FROM revision_requests ORDER BY created_at DESC, id DESC`,
      );
      return result.rows.map(mapRevision);
    },

    async getEntitlement(orderId) {
      if (!looksLikeUuid(orderId)) return null;
      const result = await db.query(
        "SELECT order_id, free_revision_spent_at, created_at FROM order_revision_entitlements WHERE order_id=$1",
        [orderId],
      );
      return result.rows[0] ? mapEntitlement(result.rows[0]) : null;
    },

    async insertEntitlement(entitlement) {
      await db.query(
        "INSERT INTO order_revision_entitlements (order_id, free_revision_spent_at, created_at) VALUES ($1,$2,$3) ON CONFLICT (order_id) DO NOTHING",
        [
          entitlement.orderId,
          entitlement.freeRevisionSpentAt,
          entitlement.createdAt,
        ],
      );
    },

    async spendEntitlement(orderId, spentAt) {
      const result = await db.query(
        "UPDATE order_revision_entitlements SET free_revision_spent_at=$2 WHERE order_id=$1 AND free_revision_spent_at IS NULL RETURNING order_id",
        [orderId, spentAt],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}

export function createManagerAuthRepository(
  db: Queryable,
): ManagerAuthRepository {
  return {
    async insertChallenge(challenge) {
      await db.query(
        "INSERT INTO manager_login_challenges (id, token_hash, created_at, expires_at, used_at) VALUES ($1,$2,$3,$4,$5)",
        [
          challenge.id,
          challenge.tokenHash,
          challenge.createdAt,
          challenge.expiresAt,
          challenge.usedAt,
        ],
      );
    },

    async consumeChallenge(tokenHash, now) {
      const result = await db.query(
        "UPDATE manager_login_challenges SET used_at=$2 WHERE token_hash=$1 AND used_at IS NULL AND expires_at > $2 RETURNING id, token_hash, created_at, expires_at, used_at",
        [tokenHash, now],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: String(row.id),
        tokenHash: String(row.token_hash),
        createdAt: dateRequired(row.created_at),
        expiresAt: dateRequired(row.expires_at),
        usedAt: dateOrNull(row.used_at),
      } satisfies LoginChallenge;
    },

    async insertSession(session) {
      await db.query(
        "INSERT INTO manager_sessions (id, token_hash, csrf_token, created_at, expires_at) VALUES ($1,$2,$3,$4,$5)",
        [
          session.id,
          session.tokenHash,
          session.csrfToken,
          session.createdAt,
          session.expiresAt,
        ],
      );
    },

    async findSessionByTokenHash(tokenHash) {
      const result = await db.query(
        "SELECT id, token_hash, csrf_token, created_at, expires_at FROM manager_sessions WHERE token_hash=$1 LIMIT 1",
        [tokenHash],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: String(row.id),
        tokenHash: String(row.token_hash),
        csrfToken: String(row.csrf_token),
        createdAt: dateRequired(row.created_at),
        expiresAt: dateRequired(row.expires_at),
      } satisfies ManagerSession;
    },

    async deleteSessionByTokenHash(tokenHash) {
      await db.query("DELETE FROM manager_sessions WHERE token_hash=$1", [
        tokenHash,
      ]);
    },
  };
}

export interface CustomerRecord {
  phone: string;
}

export interface CustomerRegistry {
  resolveByChat(chatId: string): Promise<CustomerRecord | null>;
  requireByChat(chatId: string): Promise<CustomerRecord>;
  resolveByTelegramUser(telegramUserId: string): Promise<CustomerRecord | null>;
  findChatByPhone(phone: string): Promise<string | null>;
  verifyPhoneFromContact(input: {
    chatId: string;
    telegramUserId: string;
    phone: string;
    verifiedAt: Date;
  }): Promise<CustomerRecord>;
}

export function createCustomerRegistry(db: Queryable): CustomerRegistry {
  async function resolveByChat(
    chatId: string,
  ): Promise<CustomerRecord | null> {
    const result = await db.query(
      "SELECT phone_e164 FROM customer_chat_bindings WHERE chat_id=$1 LIMIT 1",
      [chatId],
    );
    return result.rows[0] ? { phone: String(result.rows[0].phone_e164) } : null;
  }

  return {
    resolveByChat,

    async requireByChat(chatId) {
      const found = await resolveByChat(chatId);
      if (!found) {
        throw new DomainError(
          "CUSTOMER_UNVERIFIED",
          "برای استفاده از فروشگاه ابتدا شمارهٔ موبایل خود را تأیید کنید.",
        );
      }
      return found;
    },

    async resolveByTelegramUser(telegramUserId) {
      const result = await db.query(
        "SELECT phone_e164 FROM customer_chat_bindings WHERE telegram_user_id=$1 ORDER BY verified_at DESC LIMIT 1",
        [telegramUserId],
      );
      return result.rows[0] ? { phone: String(result.rows[0].phone_e164) } : null;
    },

    async findChatByPhone(phone) {
      const result = await db.query(
        "SELECT chat_id FROM customer_chat_bindings WHERE phone_e164=$1 ORDER BY verified_at DESC LIMIT 1",
        [phone],
      );
      return result.rows[0] ? String(result.rows[0].chat_id) : null;
    },

    async verifyPhoneFromContact({ chatId, telegramUserId, phone, verifiedAt }) {
      await db.query(
        "INSERT INTO customers (phone_e164) VALUES ($1) ON CONFLICT (phone_e164) DO NOTHING",
        [phone],
      );
      await db.query(
        "INSERT INTO customer_chat_bindings (chat_id, telegram_user_id, phone_e164, verified_at) VALUES ($1,$2,$3,$4) ON CONFLICT (chat_id) DO UPDATE SET telegram_user_id=EXCLUDED.telegram_user_id, phone_e164=EXCLUDED.phone_e164, verified_at=EXCLUDED.verified_at",
        [chatId, telegramUserId, phone, verifiedAt],
      );
      return { phone };
    },
  };
}

export interface ConversationStore {
  get(chatId: string): Promise<Conversation | null>;
  listAll(): Promise<Array<Conversation & { chatId: string }>>;
  lock?(chatId: string): Promise<Conversation | null>;
  save(conversation: {
    chatId: string;
    step: string | null;
    draftOrderId: string | null;
    offerId?: string | null;
    offerVersion?: number | null;
    offerDegree?: Degree | null;
  }): Promise<void>;
  clear(chatId: string): Promise<void>;
  clearByDraftOrderId(orderId: string): Promise<void>;
}

export function createConversationStore(
  db: Queryable,
  clock: { now(): Date },
): ConversationStore {
  function mapConversation(row: any): Conversation {
    return {
      step: row.step ?? null,
      draftOrderId: row.draft_order_id ? String(row.draft_order_id) : null,
      offerId: row.offer_id ? String(row.offer_id) : null,
      offerVersion:
        row.offer_version === null || row.offer_version === undefined
          ? null
          : integer(row.offer_version),
      offerDegree: row.offer_degree ? (String(row.offer_degree) as Degree) : null,
    };
  }
  return {
    async get(chatId) {
      const result = await db.query(
        "SELECT step, draft_order_id, offer_id, offer_version, offer_degree FROM bot_conversations WHERE chat_id=$1 LIMIT 1",
        [chatId],
      );
      return result.rows[0] ? mapConversation(result.rows[0]) : null;
    },
    async listAll() {
      const result = await db.query(
        "SELECT chat_id, step, draft_order_id, offer_id, offer_version, offer_degree FROM bot_conversations ORDER BY chat_id",
      );
      return result.rows.map((row) => ({
        chatId: String(row.chat_id),
        ...mapConversation(row),
      }));
    },
    async lock(chatId) {
      const result = await db.query(
        "SELECT step, draft_order_id, offer_id, offer_version, offer_degree FROM bot_conversations WHERE chat_id=$1 FOR UPDATE",
        [chatId],
      );
      return result.rows[0] ? mapConversation(result.rows[0]) : null;
    },

    async save({
      chatId,
      step,
      draftOrderId,
      offerId = null,
      offerVersion = null,
      offerDegree = null,
    }) {
      if ((offerId === null) !== (offerVersion === null)) {
        throw new DomainError(
          "INVALID_INPUT",
          "شناسه و نسخهٔ پیشنهاد باید با هم ثبت شوند.",
        );
      }
      if (offerId !== null && draftOrderId === null) {
        throw new DomainError(
          "INVALID_INPUT",
          "پیشنهاد باید به یک پیش‌نویس متصل باشد.",
        );
      }
      await db.query(
        "INSERT INTO bot_conversations (chat_id, step, draft_order_id, offer_id, offer_version, offer_degree, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (chat_id) DO UPDATE SET step=EXCLUDED.step, draft_order_id=EXCLUDED.draft_order_id, offer_id=EXCLUDED.offer_id, offer_version=EXCLUDED.offer_version, offer_degree=EXCLUDED.offer_degree, updated_at=EXCLUDED.updated_at",
        [chatId, step, draftOrderId, offerId, offerVersion, offerDegree, clock.now()],
      );
    },

    async clear(chatId) {
      await db.query("DELETE FROM bot_conversations WHERE chat_id=$1", [chatId]);
    },

    async clearByDraftOrderId(orderId) {
      if (!looksLikeUuid(orderId)) return;
      await db.query("DELETE FROM bot_conversations WHERE draft_order_id=$1", [
        orderId,
      ]);
    },
  };
}

export interface ScheduleJobInput {
  kind: string;
  dedupeKey: string;
  runAt: Date;
  payload: unknown;
  maxAttempts?: number;
  backoffMs?: number;
}

export async function scheduleJob(
  db: Queryable,
  job: ScheduleJobInput,
  now: Date,
): Promise<void> {
  await db.query(
    `INSERT INTO jobs (id, kind, dedupe_key, payload, run_at, status, attempts, max_attempts, created_at, updated_at)
     VALUES ($1,$2,$3,$4::jsonb,$5,'pending',0,$6,$7,$7)
     ON CONFLICT (dedupe_key) DO UPDATE SET
       kind=EXCLUDED.kind,
       payload=EXCLUDED.payload,
       run_at=EXCLUDED.run_at,
       status='pending',
       attempts=0,
       max_attempts=EXCLUDED.max_attempts,
       last_error=NULL,
       completed_at=NULL,
       locked_until=NULL,
       updated_at=EXCLUDED.updated_at
     WHERE jobs.status='failed'`,
    [
      randomUUID(),
      job.kind,
      job.dedupeKey,
      JSON.stringify(job.payload ?? {}),
      job.runAt,
      job.maxAttempts ?? 8,
      now,
    ],
  );
}

export function createJobSchedulerStore(pool: Pool): JobSchedulerStore {
  let lockClient: PoolClient | null = null;

  function mapJob(row: any): JobSchedulerJob {
    const kind = String(row.kind);
    const attempts = integer(row.attempts);
    const backoffMs = kind.endsWith(".deadline_due")
      ? 60_000
      : Math.min(60 * 60 * 1000, 5_000 * 2 ** Math.max(0, attempts - 1));
    return {
      id: String(row.id),
      kind,
      dedupeKey: String(row.dedupe_key),
      payload: row.payload,
      runAt: dateRequired(row.run_at),
      status: String(row.status),
      attempts,
      maxAttempts: integer(row.max_attempts),
      backoffMs,
      lockedUntil: dateOrNull(row.locked_until),
      lastError: row.last_error ?? null,
      completedAt: dateOrNull(row.completed_at),
      createdAt: dateRequired(row.created_at),
      updatedAt: dateRequired(row.updated_at),
    };
  }

  return {
    async tryAcquireAdvisoryLock(key) {
      if (lockClient) return true;
      const client = await pool.connect();
      try {
        const result = await client.query(
          "SELECT pg_try_advisory_lock(hashtext($1::text)) AS acquired",
          [String(key)],
        );
        if (result.rows[0]?.acquired === true) {
          lockClient = client;
          return true;
        }
        client.release();
        return false;
      } catch (error) {
        client.release();
        throw error;
      }
    },

    async releaseAdvisoryLock(key) {
      const client = lockClient;
      lockClient = null;
      if (!client) return;
      try {
        await client.query(
          "SELECT pg_advisory_unlock(hashtext($1::text))",
          [String(key)],
        );
      } finally {
        client.release();
      }
    },

    async reclaimStaleRunningJobs(now) {
      const result = await pool.query(
        "UPDATE jobs SET status='pending', locked_until=NULL, updated_at=$1 WHERE status='running' AND (locked_until IS NULL OR locked_until < $1)",
        [now],
      );
      return result.rowCount ?? 0;
    },

    async claimNextDueJob(now, leaseMs) {
      const result = await pool.query(
        `WITH next_job AS (
           SELECT id FROM jobs
           WHERE status='pending' AND run_at <= $1
           ORDER BY run_at ASC, created_at ASC
           FOR UPDATE SKIP LOCKED
           LIMIT 1
         )
         UPDATE jobs AS j
         SET status='running', attempts=j.attempts + 1, locked_until=$2, updated_at=$1
         FROM next_job
         WHERE j.id = next_job.id
         RETURNING j.id, j.kind, j.dedupe_key, j.payload, j.run_at, j.status, j.attempts, j.max_attempts, j.locked_until, j.last_error, j.completed_at, j.created_at, j.updated_at`,
        [now, new Date(now.getTime() + leaseMs)],
      );
      return result.rows[0] ? mapJob(result.rows[0]) : null;
    },

    async markJobDone(jobId, now = new Date()) {
      await pool.query(
        "UPDATE jobs SET status='done', completed_at=$2, updated_at=$2, locked_until=NULL, last_error=NULL WHERE id=$1",
        [jobId, now],
      );
    },

    async markJobPending(jobId, patch = {}) {
      const now = patch.updatedAt ?? new Date();
      await pool.query(
        `UPDATE jobs SET status='pending', attempts=COALESCE($2, attempts), last_error=$3, run_at=COALESCE($4, run_at), updated_at=$5, locked_until=NULL WHERE id=$1`,
        [jobId, patch.attempts ?? null, patch.lastError ?? null, patch.runAt ?? null, now],
      );
    },

    async markJobFailed(jobId, patch = {}) {
      const now = patch.updatedAt ?? new Date();
      await pool.query(
        `UPDATE jobs SET status='failed', attempts=COALESCE($2, attempts), last_error=$3, completed_at=COALESCE($4, $5), updated_at=$5, locked_until=NULL WHERE id=$1`,
        [jobId, patch.attempts ?? null, patch.lastError ?? null, patch.completedAt ?? null, now],
      );
    },

    async listAll() {
      const result = await pool.query(
        "SELECT id, kind, dedupe_key, payload, run_at, status, attempts, max_attempts, locked_until, last_error, completed_at, created_at, updated_at FROM jobs ORDER BY created_at ASC, id ASC",
      );
      return result.rows.map(mapJob);
    },

    async retire(jobOrId, now = new Date()) {
      const id = typeof jobOrId === "string" ? jobOrId : jobOrId.id;
      const dedupeKey =
        typeof jobOrId === "string" ? null : jobOrId.dedupeKey ?? null;
      if (!id && !dedupeKey) return;
      await pool.query(
        dedupeKey
          ? "UPDATE jobs SET status='done', completed_at=COALESCE(completed_at,$3), updated_at=$3, last_error=NULL, locked_until=NULL WHERE (id=$1 OR dedupe_key=$2) AND status NOT IN ('done','failed')"
          : "UPDATE jobs SET status='done', completed_at=COALESCE(completed_at,$2), updated_at=$2, last_error=NULL, locked_until=NULL WHERE id=$1 AND status NOT IN ('done','failed')",
        dedupeKey ? [id, dedupeKey, now] : [id, now],
      );
    },
  };
}

export function createMaintenanceCleanupRepository(
  db: Queryable,
): MaintenanceCleanupRepository {
  return {
    async deleteExpiredLoginChallenges(now) {
      const result = await db.query(
        "DELETE FROM manager_login_challenges WHERE expires_at <= $1",
        [now],
      );
      return result.rowCount ?? 0;
    },

    async deleteExpiredManagerSessions(now) {
      const result = await db.query(
        "DELETE FROM manager_sessions WHERE expires_at <= $1",
        [now],
      );
      return result.rowCount ?? 0;
    },

    async deleteFinishedJobsBefore(cutoff) {
      const result = await db.query(
        "DELETE FROM jobs WHERE status IN ('done','failed') AND COALESCE(completed_at, updated_at) < $1",
        [cutoff],
      );
      return result.rowCount ?? 0;
    },
  };
}

export interface TelegramUpdatesStore {
  beginUpdate(updateId: number, receivedAt: Date): Promise<"new" | "processed" | "in_progress">;
  markProcessed(updateId: number, processedAt: Date): Promise<void>;
}

export function createTelegramUpdatesStore(db: Queryable): TelegramUpdatesStore {
  return {
    async beginUpdate(updateId, receivedAt) {
      const inserted = await db.query(
        "INSERT INTO telegram_updates (update_id, received_at, processed_at) VALUES ($1,$2,NULL) ON CONFLICT (update_id) DO NOTHING RETURNING update_id",
        [updateId, receivedAt],
      );
      if ((inserted.rowCount ?? 0) > 0) return "new";
      const existing = await db.query(
        "SELECT processed_at FROM telegram_updates WHERE update_id=$1",
        [updateId],
      );
      if (existing.rows[0]?.processed_at) return "processed";
      return "in_progress";
    },

    async markProcessed(updateId, processedAt) {
      await db.query(
        "UPDATE telegram_updates SET processed_at=$2 WHERE update_id=$1",
        [updateId, processedAt],
      );
    },
  };
}

export interface PostgresUnitOfWork extends UnitOfWork {
  transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T>;
}

export interface WiringDependencies {
  pool: Pool;
  clock: { now(): Date };
  idSource: { next(): string };
  gateway: OperationsGateway &
    RefundGateway & {
      invoiceLimits?: { minStars: number; maxStars: number };
    };
  deliverablesGateway: DeliverablesGateway;
  deliveryChatId: string;
  supportUsername?: string;
  supportEmail?: string;
  channelUrl?: string;
  logger?: any;
}

export interface PostgresEnvironment {
  uow: PostgresUnitOfWork;
  buildScope(db: Queryable): OperationsScope;
  createPricingModule(db: Queryable): ReturnType<typeof createPricing>;
  createOrdersModule(db: Queryable): ReturnType<typeof createOrders>;
  createPaymentsModule(db: Queryable): ReturnType<typeof createPayments>;
  createDeliverablesModule(db: Queryable): ReturnType<typeof createDeliverables>;
  createRevisionsModule(db: Queryable): ReturnType<typeof createRevisions>;
}

export function createPostgresEnvironment({
  pool,
  clock,
  idSource,
  gateway,
  deliverablesGateway,
  deliveryChatId,
}: WiringDependencies): PostgresEnvironment {
  const als = new AsyncLocalStorage<PoolClient>();

  function createPricingFor(db: Queryable) {
    const repository = createPricingRepository(db, (work) =>
      transaction((client) => work(createPricingRepository(client))),
    );
    return createPricing({
      repository,
      clock,
      invoiceLimits: gateway.invoiceLimits,
    });
  }

  function createOrdersModule(db: Queryable) {
    return createOrders({
      repository: createOrdersRepository(db),
      pricing: createPricingFor(db),
      clock,
      idSource,
    });
  }

  function createPaymentsModule(db: Queryable) {
    return createPayments({
      repository: createPaymentsRepository(db),
      clock,
      gateway,
    });
  }

  function createDeliverablesModule(db: Queryable) {
    return createDeliverables({
      repository: createDeliverablesRepository(db),
      gateway: deliverablesGateway,
      clock,
      idSource,
      deliveryChatId,
    });
  }

  function buildScope(db: Queryable): OperationsScope {
    const customers = createCustomerRegistry(db);
    const conversations = createConversationStore(db, clock);
    const pricing = createPricingFor(db);
    const orders = createOrders({
      repository: createOrdersRepository(db),
      pricing,
      clock,
      idSource,
    });
    const payments = createPaymentsModule(db);
    const deliverables = createDeliverablesModule(db);
    const revisions = createRevisions({
      repository: createRevisionsRepository(db),
      orders,
      deliverables,
      pricing,
      clock,
      idSource,
    });
    return {
      customers,
      conversations,
      orders,
      payments,
      deliverables,
      revisions,
      scheduler: {
        schedule(job) {
          return scheduleJob(
            db,
            {
              kind: job.kind,
              dedupeKey: job.dedupeKey,
              runAt: job.runAt,
              payload: job.payload,
              maxAttempts: job.maxAttempts,
              backoffMs: job.backoffMs,
            },
            clock.now(),
          );
        },
      },
    };
  }

  async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const existing = als.getStore();
    if (existing) return work(existing);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await als.run(client, () => work(client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Preserve the original failure.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  const uow: PostgresUnitOfWork = {
    run(work) {
      const existing = als.getStore();
      if (existing) return work(buildScope(existing));
      return transaction(async (client) => work(buildScope(client)));
    },
    transaction,
  };

  return {
    uow,
    buildScope,
    createPricingModule(db) {
      return createPricingFor(db);
    },
    createOrdersModule,
    createPaymentsModule,
    createDeliverablesModule,
    createRevisionsModule(db) {
      const pricing = createPricingFor(db);
      const orders = createOrders({
        repository: createOrdersRepository(db),
        pricing,
        clock,
        idSource,
      });
      const deliverables = createDeliverablesModule(db);
      return createRevisions({
        repository: createRevisionsRepository(db),
        orders,
        deliverables,
        pricing,
        clock,
        idSource,
      });
    },
  };
}

export {
  createManagerAuthRepository as managerAuthRepositoryFactory,
};
