import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { expect } from "vitest";
import { parseConfig } from "../../src/app/config";
import { createServer } from "../../src/app/server";
import { createOperations } from "../../src/app/operations/index";
import { createManagerAuthentication } from "../../src/modules/manager-console/index";
import {
  DomainError,
  createOrders,
  createPricing,
} from "../../src/modules/ordering/index";
import { createPayments } from "../../src/modules/payments/index";
import {
  cleanupStaleTempFiles,
  createDeliverables,
} from "../../src/modules/deliverables/index";
import {
  DEFAULT_IP,
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cookieValue,
  createClock,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  postForm,
} from "./spec-03-ticket-02-harness";
import {
  FakeCustomers,
  FakeConversationStore,
  FakePaymentsRepository,
  makeOrder,
  makeStateOrder,
} from "./spec-03-ticket-05-harness";
import {
  FakeGateway as BaseFakeGateway,
  FakeOrdersRepository as BaseFakeOrdersRepository,
  FakeScheduler,
} from "./spec-03-ticket-06-harness";

export {
  DEFAULT_IP,
  DomainError,
  FakeCustomers,
  FakeConversationStore,
  FakeIdSource,
  FakeManagerAuthRepository,
  FakeOneTimeCodeSource,
  FakePaymentsRepository,
  FakeScheduler,
  SESSION_COOKIE,
  VALID_ENV,
  authRefusal,
  cleanupStaleTempFiles,
  cookieValue,
  createClock,
  createDeliverables,
  findCookie,
  getWithSession,
  header,
  loginViaHttp,
  makeOrder,
  makeStateOrder,
  postForm,
};

export const NOW = new Date("2026-06-15T12:00:00.000Z");
export const LATER = new Date("2026-06-15T13:00:00.000Z");
export const FLASH_COOKIE = "os_manager_flash";
export const DELIVERY_CHAT_ID = "-100900002";
export const MANAGER_CHAT_ID = "900001";
export const PACKAGE_FILE_NAME = "proposal.zip";
export const MAX_PACKAGE_BYTES = 50 * 1024 * 1024;
export const REQUIRED_PACKAGE_FILES = [
  "proposal.pdf",
  "proposal.docx",
  "slides.pdf",
  "slides.html",
] as const;

const createdTempDirs: string[] = [];

export function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "open-science-spec04-"));
  createdTempDirs.push(dir);
  return dir;
}

export function cleanupCreatedTempDirs(): void {
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface ZipEntryInput {
  name: string;
  data?: string | Buffer;
  encrypted?: boolean;
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZip(entries: ZipEntryInput[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data ?? "", "utf8");
    const checksum = crc32(data);
    const flags = (entry.encrypted ? 0x0001 : 0) | 0x0800;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localChunks.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralChunks.push(central, name);

    offset += local.length + name.length + data.length;
  }

  const centralDirectory = Buffer.concat(centralChunks);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDirectory, end]);
}

export function validPackageEntries(
  overrides: { extra?: ZipEntryInput[]; omit?: readonly string[]; encrypted?: string } = {},
): ZipEntryInput[] {
  const required: ZipEntryInput[] = [
    { name: "proposal.pdf", data: "%PDF-1.4\nproposal body\n" },
    { name: "proposal.docx", data: "PK\x03\x04 proposal docx fixture" },
    { name: "slides.pdf", data: "%PDF-1.4\nslides body\n" },
    { name: "slides.html", data: "<!doctype html><html><body>slides</body></html>" },
  ].filter((entry) => !(overrides.omit ?? []).includes(entry.name));
  if (overrides.encrypted) {
    for (const entry of required) {
      if (entry.name === overrides.encrypted) entry.encrypted = true;
    }
  }
  return [...required, ...(overrides.extra ?? [])];
}

export function writeZipFixture(
  dir: string,
  fileName: string,
  entries: ZipEntryInput[],
  options: { bytes?: Buffer } = {},
): { path: string; bytes: Buffer } {
  mkdirSync(dir, { recursive: true });
  const bytes = options.bytes ?? buildZip(entries);
  const filePath = join(dir, fileName);
  writeFileSync(filePath, bytes);
  return { path: filePath, bytes };
}

export class FakeOrdersRepository extends BaseFakeOrdersRepository {
  failNextUpdateWith: Error | null = null;

  private maybeFailDomainUpdate() {
    if (!this.failNextUpdateWith) return;
    const error = this.failNextUpdateWith;
    this.failNextUpdateWith = null;
    throw error;
  }

  async update(row: any): Promise<void> {
    this.maybeFailDomainUpdate();
    return super.update(row);
  }

  async updateIfState(row: any, expectedState: string): Promise<boolean> {
    this.maybeFailDomainUpdate();
    return super.updateIfState(row, expectedState);
  }
}

export class FakeDeliverablesRepository {
  rows = new Map<string, any>();

  snapshot() {
    return new Map(
      [...this.rows.entries()].map(([id, row]) => [id, structuredClone(row)]),
    );
  }

  restore(snapshot: Map<string, any>) {
    this.rows = snapshot;
  }

  all(): any[] {
    return [...this.rows.values()].map((row) => structuredClone(row));
  }

  private validate(row: any) {
    if (!row || typeof row.id !== "string" || row.id.length === 0) {
      throw new Error("Deliverable id is required");
    }
    if (typeof row.orderId !== "string" || row.orderId.length === 0) {
      throw new Error("Deliverable orderId is required");
    }
    if (!Number.isInteger(row.version) || row.version < 1) {
      throw new Error("Deliverable version must be a positive integer");
    }
    if (row.deliveredAt !== null && row.deliveredAt !== undefined && !(row.deliveredAt instanceof Date)) {
      throw new Error("Deliverable deliveredAt must be a Date or null");
    }
  }

  async insert(row: any) {
    this.validate(row);
    for (const existing of this.rows.values()) {
      if (existing.orderId === row.orderId && existing.version === row.version) {
        throw new Error("unique (order_id, version) constraint violated");
      }
      if (
        row.revisionRequestId !== null &&
        row.revisionRequestId !== undefined &&
        existing.revisionRequestId === row.revisionRequestId
      ) {
        throw new Error("unique revision_request_id constraint violated");
      }
    }
    this.rows.set(row.id, structuredClone(row));
  }

  async update(row: any) {
    this.validate(row);
    if (!this.rows.has(row.id)) {
      throw new Error("Deliverable not found");
    }
    for (const existing of this.rows.values()) {
      if (existing.id === row.id) continue;
      if (existing.orderId === row.orderId && existing.version === row.version) {
        throw new Error("unique (order_id, version) constraint violated");
      }
      if (
        row.revisionRequestId !== null &&
        row.revisionRequestId !== undefined &&
        existing.revisionRequestId === row.revisionRequestId
      ) {
        throw new Error("unique revision_request_id constraint violated");
      }
    }
    this.rows.set(row.id, structuredClone(row));
  }

  async getById(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }

  async listByOrder(orderId: string): Promise<any[]> {
    return [...this.rows.values()]
      .filter((row) => row.orderId === orderId)
      .sort((left, right) => left.version - right.version)
      .map((row) => structuredClone(row));
  }

  async listForOrder(orderId: string): Promise<any[]> {
    return this.listByOrder(orderId);
  }

  async listByOrderId(orderId: string): Promise<any[]> {
    return this.listByOrder(orderId);
  }

  async findByOrderAndVersion(orderId: string, version: number) {
    const row = [...this.rows.values()].find(
      (candidate) => candidate.orderId === orderId && candidate.version === version,
    );
    return row ? structuredClone(row) : null;
  }

  async findByRevisionRequestId(revisionRequestId: string) {
    const row = [...this.rows.values()].find(
      (candidate) => candidate.revisionRequestId === revisionRequestId,
    );
    return row ? structuredClone(row) : null;
  }

  async listAll(): Promise<any[]> {
    return this.all();
  }
}

export class FakeGateway extends BaseFakeGateway {
  uploadCalls: Array<{
    chatId: string;
    uploadPath: string;
    fileName?: string;
    caption?: string;
  }> = [];
  documents: any[] = [];
  deletedMessages: any[] = [];
  sendDocumentError: Error | null = null;
  sendDocumentGate: Promise<void> | null = null;
  inFlightUploads = 0;
  maxConcurrentUploads = 0;
  private uploadWaiters: Array<{ count: number; resolve: () => void }> = [];
  private messageSeq = 900;

  waitForUploads(count = 1, timeoutMs = 5000): Promise<void> {
    if (this.uploadCalls.length >= count) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.uploadWaiters = this.uploadWaiters.filter(
          (waiter) => waiter.resolve !== wrappedResolve,
        );
        reject(new Error(`no document upload started within ${timeoutMs}ms`));
      }, timeoutMs);
      const wrappedResolve = () => {
        clearTimeout(timer);
        resolve();
      };
      this.uploadWaiters.push({ count, resolve: wrappedResolve });
    });
  }

  private resolveUploadWaiters() {
    const stillWaiting: Array<{ count: number; resolve: () => void }> = [];
    for (const waiter of this.uploadWaiters) {
      if (this.uploadCalls.length >= waiter.count) {
        waiter.resolve();
      } else {
        stillWaiting.push(waiter);
      }
    }
    this.uploadWaiters = stillWaiting;
  }

  async sendDocument(input: any) {
    if (typeof input?.uploadPath === "string") {
      const call = {
        chatId: input.chatId,
        uploadPath: input.uploadPath,
        fileName: input.fileName,
        caption: input.caption,
      };
      this.uploadCalls.push(structuredClone(call));
      this.resolveUploadWaiters();
      this.inFlightUploads += 1;
      this.maxConcurrentUploads = Math.max(
        this.maxConcurrentUploads,
        this.inFlightUploads,
      );
      try {
        if (this.sendDocumentGate) await this.sendDocumentGate;
        if (this.sendDocumentError) throw this.sendDocumentError;
        const fileName = input.fileName ?? basename(input.uploadPath);
        const ref = {
          chatId: input.chatId,
          messageId: ++this.messageSeq,
          fileId: `tg-file-${this.documents.length + 1}`,
          fileUniqueId: `tg-unique-${this.documents.length + 1}`,
          fileName,
          fileSize: statSync(input.uploadPath).size,
        };
        this.documents.push(structuredClone(ref));
        return structuredClone(ref);
      } finally {
        this.inFlightUploads -= 1;
      }
    }

    const ref = {
      chatId: input.chatId,
      messageId: ++this.messageSeq,
      fileId: input.fileId,
      fileUniqueId: `tg-unique-${this.documents.length + 1}`,
      fileName: input.fileName,
      fileSize: input.fileSize,
    };
    this.documents.push(structuredClone(ref));
    return structuredClone(ref);
  }

  async deleteMessage(input: any) {
    this.deletedMessages.push(structuredClone(input));
  }
}

export interface WorldOptions {
  env?: Record<string, string | undefined>;
  tokens?: string[];
  initialNow?: Date;
  orders?: any[];
  payments?: any[];
  invoices?: any[];
}

export function createDeliverablesRuntime(options: WorldOptions = {}) {
  const tempDir = makeTempDir();
  const env = {
    ...VALID_ENV,
    TELEGRAM_DELIVERY_CHAT_ID: DELIVERY_CHAT_ID,
    TEMP_DIR: tempDir,
    ...(options.env ?? {}),
  };
  const config = parseConfig(env);
  const gateway = new FakeGateway();
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const repository = new FakeDeliverablesRepository();
  const deliverables = createDeliverables({
    repository,
    gateway,
    clock,
    idSource,
    deliveryChatId: config.telegramDeliveryChatId,
  } as any);
  return {
    config,
    tempDir,
    gateway,
    clock,
    idSource,
    repository,
    deliverables,
  };
}

export function createWorld(options: WorldOptions = {}) {
  const tempDir = makeTempDir();
  const env = {
    ...VALID_ENV,
    TELEGRAM_DELIVERY_CHAT_ID: DELIVERY_CHAT_ID,
    TEMP_DIR: tempDir,
    ...(options.env ?? {}),
  };
  const config = parseConfig(env);
  const repository = new FakeManagerAuthRepository();
  const clock = createClock(options.initialNow ?? NOW);
  const idSource = new FakeIdSource();
  const oneTimeCodeSource = new FakeOneTimeCodeSource(options.tokens ?? []);
  const gateway = new FakeGateway();
  const managerAuth = createManagerAuthentication({
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    loginChallengeTtlSeconds: config.loginChallengeTtlSeconds,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  const ordersRepository = new FakeOrdersRepository();
  const paymentsRepository = new FakePaymentsRepository();
  const deliverablesRepository = new FakeDeliverablesRepository();
  const scheduler = new FakeScheduler();
  const conversations = new FakeConversationStore();
  const customers = new FakeCustomers();

  for (const order of options.orders ?? []) ordersRepository.seed(order);
  for (const payment of options.payments ?? []) paymentsRepository.seedPayment(payment);
  for (const invoice of options.invoices ?? []) void paymentsRepository.insertInvoice(invoice);

  const orders = createOrders({
    repository: ordersRepository,
    pricing: createPricing(),
    clock,
    idSource,
  });
  const payments = createPayments({ repository: paymentsRepository, clock });
  const deliverables = createDeliverables({
    repository: deliverablesRepository,
    gateway,
    clock,
    idSource,
    deliveryChatId: config.telegramDeliveryChatId,
  } as any);

  const scope = {
    customers,
    conversations,
    orders,
    payments,
    deliverables,
    scheduler,
  };

  let queue: Promise<unknown> = Promise.resolve();
  const uow = {
    run<T>(work: (current: typeof scope) => Promise<T>): Promise<T> {
      const next = queue.then(async () => {
        const ordersSnapshot = ordersRepository.snapshot();
        const paymentsSnapshot = paymentsRepository.snapshot();
        const deliverablesSnapshot = deliverablesRepository.snapshot();
        const schedulerSnapshot = scheduler.snapshot();
        const conversationsSnapshot = conversations.snapshot();
        try {
          return await work(scope);
        } catch (error) {
          ordersRepository.restore(ordersSnapshot);
          paymentsRepository.restore(paymentsSnapshot);
          deliverablesRepository.restore(deliverablesSnapshot);
          scheduler.restore(schedulerSnapshot);
          conversations.restore(conversationsSnapshot);
          throw error;
        }
      });
      queue = next.then(
        () => undefined,
        () => undefined,
      );
      return next as Promise<T>;
    },
  };

  const operations = createOperations({ uow, gateway, clock, idSource } as any);
  const app = createServer({
    config,
    managerAuth,
    gateway,
    clock,
    orders,
    payments,
    deliverables,
    operations,
  } as any);

  return {
    app,
    config,
    tempDir,
    repository,
    clock,
    idSource,
    oneTimeCodeSource,
    gateway,
    managerAuth,
    ordersRepository,
    paymentsRepository,
    deliverablesRepository,
    scheduler,
    conversations,
    customers,
    orders,
    payments,
    deliverables,
    uow,
    operations,
  };
}

export async function loggedInWorld(options: WorldOptions = {}) {
  const world = createWorld(options);
  const login = await loginViaHttp(world as any);
  return { world, login };
}

export function deliverablePath(orderId: string): string {
  return `/manager/orders/${encodeURIComponent(orderId)}/deliverable`;
}

export function getOrderDetail(
  world: ReturnType<typeof createWorld>,
  rawSessionToken: string,
  orderId: string,
  extraHeaders: Record<string, string> = {},
) {
  return getWithSession(
    world.app,
    `/manager/orders/${encodeURIComponent(orderId)}`,
    rawSessionToken,
    extraHeaders,
  );
}

export interface MultipartUploadInput {
  zip?: Buffer;
  entries?: ZipEntryInput[];
  fileName?: string;
  fieldName?: string;
  csrfToken?: string | null;
  cookie?: string | null;
  headers?: Record<string, string>;
}

export function buildMultipartUpload(input: {
  bytes: Buffer;
  fileName: string;
  fieldName: string;
  csrfToken?: string | null;
}) {
  const boundary = "----OpenScienceSpec04Boundary7MA4YWxkTrZu0gW";
  const chunks: Buffer[] = [];
  if (input.csrfToken !== undefined && input.csrfToken !== null) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="csrf_token"\r\n\r\n${input.csrfToken}\r\n`,
        "utf8",
      ),
    );
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${input.fieldName}"; filename="${input.fileName}"\r\nContent-Type: application/zip\r\n\r\n`,
      "utf8",
    ),
  );
  chunks.push(input.bytes);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

export function postUpload(
  world: ReturnType<typeof createWorld>,
  rawSessionToken: string | null,
  orderId: string,
  input: MultipartUploadInput = {},
) {
  const bytes = input.zip ?? buildZip(input.entries ?? validPackageEntries());
  const { body, contentType } = buildMultipartUpload({
    bytes,
    fileName: input.fileName ?? PACKAGE_FILE_NAME,
    fieldName: input.fieldName ?? "package",
    csrfToken: input.csrfToken,
  });
  const headers: Record<string, string> = {
    "content-type": contentType,
    ...(input.headers ?? {}),
  };
  if (input.cookie !== undefined) {
    if (input.cookie !== null) headers.cookie = input.cookie;
  } else if (rawSessionToken !== null) {
    headers.cookie = `${SESSION_COOKIE}=${rawSessionToken}`;
  }
  return world.app.inject({
    method: "POST",
    url: deliverablePath(orderId),
    remoteAddress: DEFAULT_IP,
    headers,
    payload: body as any,
  });
}

export async function expectDomainCode(
  promise: Promise<unknown>,
  code: string,
): Promise<Error> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toMatchObject({ code });
  const error = caught as Error;
  expect(error.message).toMatch(/[\u0600-\u06FF]/);
  return error;
}

export async function attachReadyDeliverable(orders: any, orderId: string) {
  const method = orders?.attachReadyDeliverable;
  if (typeof method !== "function") {
    throw new Error("Orders.attachReadyDeliverable is not implemented");
  }
  return method.call(orders, orderId);
}

export function tempEntries(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir) : [];
}

export function listUploadPaths(world: ReturnType<typeof createWorld>): string[] {
  return world.gateway.uploadCalls.map((call) => call.uploadPath);
}

export function assertUploadPathIsBounded(
  tempDir: string,
  uploadPath: string,
  originalFileName = PACKAGE_FILE_NAME,
) {
  expect(dirname(uploadPath)).toBe(tempDir);
  expect(basename(uploadPath)).not.toBe(originalFileName);
  expect(basename(uploadPath).length).toBeGreaterThan(0);
}
