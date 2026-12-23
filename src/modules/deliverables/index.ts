import {
  closeSync,
  fstatSync,
  openSync,
  readdirSync,
  readSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { DomainError } from "../ordering/index";

export const PACKAGE_FILE_NAME = "proposal.zip";
export const MAX_PACKAGE_BYTES = 50 * 1024 * 1024;
export const REQUIRED_PACKAGE_FILES = [
  "proposal.pdf",
  "proposal.docx",
  "slides.pdf",
  "slides.html",
] as const;

export interface TelegramFileRef {
  chatId: string;
  messageId: number;
  fileId: string;
  fileUniqueId: string;
  fileName: string;
  fileSize: number;
}

export interface DeliverableVersion {
  id: string;
  orderId: string;
  version: number;
  revisionRequestId: string | null;
  fileName: string;
  telegramChatId: string;
  telegramMessageId: number;
  telegramFileId: string;
  telegramFileUniqueId: string;
  fileSizeBytes: number;
  uploadedAt: Date;
  deliveredAt: Date | null;
}

export interface DeliverablesRepository {
  insert(version: DeliverableVersion): Promise<void>;
  update(version: DeliverableVersion): Promise<void>;
  getById(id: string): Promise<DeliverableVersion | null>;
  listByOrder(orderId: string): Promise<DeliverableVersion[]>;
}

export interface DeliverablesGateway {
  sendDocument(input:
    | {
        chatId: string;
        uploadPath: string;
        fileName?: string;
        caption?: string;
      }
    | {
        chatId: string;
        fileId: string;
        fileName?: string;
        caption?: string;
      }): Promise<TelegramFileRef>;
}

export interface DeliverablesDependencies {
  repository: DeliverablesRepository;
  gateway: DeliverablesGateway;
  clock: { now(): Date };
  idSource: { next(): string };
  deliveryChatId: string;
}

export interface Deliverables {
  preparePackage(uploadPath: string): Promise<TelegramFileRef>;
  registerVersion(input: {
    orderId: string;
    ref: TelegramFileRef;
    revisionRequestId?: string | null;
  }): Promise<DeliverableVersion>;
  listVersions(orderId: string): Promise<DeliverableVersion[]>;
  currentVersion(orderId: string): Promise<DeliverableVersion | null>;
  firstDeliveredAt(orderId: string): Promise<Date | null>;
  markDelivered(versionId: string): Promise<DeliverableVersion>;
}

const INVALID_PACKAGE_MESSAGE =
  "بستهٔ تحویل نامعتبر است. فایل باید یک آرشیو زیپ خوانا و بدون رمز باشد که چهار فایل proposal.pdf، proposal.docx، slides.pdf و slides.html را در ریشه داشته باشد.";

function invalidPackage(): DomainError {
  return new DomainError("PACKAGE_INVALID", INVALID_PACKAGE_MESSAGE);
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const MAX_EOCD_SEARCH = 22 + 0xffff;

function readZipEntryNames(uploadPath: string): string[] {
  let fd: number | undefined;
  try {
    fd = openSync(uploadPath, "r");
    const size = fstatSync(fd).size;
    if (size < 22) throw invalidPackage();

    const tailLength = Math.min(size, MAX_EOCD_SEARCH);
    const tail = Buffer.alloc(tailLength);
    readSync(fd, tail, 0, tailLength, size - tailLength);

    let eocdOffset = -1;
    for (let offset = tail.length - 22; offset >= 0; offset -= 1) {
      if (tail.readUInt32LE(offset) !== EOCD_SIGNATURE) continue;
      const commentLength = tail.readUInt16LE(offset + 20);
      if (offset + 22 + commentLength === tail.length) {
        eocdOffset = offset;
        break;
      }
    }
    if (eocdOffset === -1) throw invalidPackage();

    const diskNumber = tail.readUInt16LE(eocdOffset + 4);
    const centralDirectoryDisk = tail.readUInt16LE(eocdOffset + 6);
    const entriesOnDisk = tail.readUInt16LE(eocdOffset + 8);
    const totalEntries = tail.readUInt16LE(eocdOffset + 10);
    const centralDirectorySize = tail.readUInt32LE(eocdOffset + 12);
    const centralDirectoryOffset = tail.readUInt32LE(eocdOffset + 16);
    if (
      diskNumber !== 0 ||
      centralDirectoryDisk !== 0 ||
      entriesOnDisk !== totalEntries
    ) {
      throw invalidPackage();
    }
    if (
      totalEntries === 0xffff ||
      centralDirectorySize === 0xffffffff ||
      centralDirectoryOffset === 0xffffffff
    ) {
      throw invalidPackage();
    }
    if (centralDirectoryOffset + centralDirectorySize > size) {
      throw invalidPackage();
    }

    const centralDirectory = Buffer.alloc(centralDirectorySize);
    readSync(
      fd,
      centralDirectory,
      0,
      centralDirectorySize,
      centralDirectoryOffset,
    );

    const names: string[] = [];
    let cursor = 0;
    for (let index = 0; index < totalEntries; index += 1) {
      if (
        cursor + 46 > centralDirectory.length ||
        centralDirectory.readUInt32LE(cursor) !== CENTRAL_DIRECTORY_SIGNATURE
      ) {
        throw invalidPackage();
      }
      const flags = centralDirectory.readUInt16LE(cursor + 8);
      const nameLength = centralDirectory.readUInt16LE(cursor + 28);
      const extraLength = centralDirectory.readUInt16LE(cursor + 30);
      const commentLength = centralDirectory.readUInt16LE(cursor + 32);
      const recordLength = 46 + nameLength + extraLength + commentLength;
      if (cursor + recordLength > centralDirectory.length) {
        throw invalidPackage();
      }
      if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0) {
        throw invalidPackage();
      }
      const nameStart = cursor + 46;
      names.push(
        centralDirectory
          .subarray(nameStart, nameStart + nameLength)
          .toString("utf8"),
      );
      cursor += recordLength;
    }
    return names;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw invalidPackage();
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function validatePackage(uploadPath: string): void {
  const entryNames = new Set(readZipEntryNames(uploadPath));
  for (const requiredName of REQUIRED_PACKAGE_FILES) {
    if (!entryNames.has(requiredName)) throw invalidPackage();
  }
}

export function cleanupStaleTempFiles(tempDir: string): void {
  let entries: string[];
  try {
    entries = readdirSync(tempDir);
  } catch (error) {
    if ((error as { code?: string }).code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    rmSync(join(tempDir, entry), { recursive: true, force: true });
  }
}

export function createDeliverables({
  repository,
  gateway,
  clock,
  idSource,
  deliveryChatId,
}: DeliverablesDependencies): Deliverables {
  async function listVersions(orderId: string): Promise<DeliverableVersion[]> {
    const versions = await repository.listByOrder(orderId);
    return [...versions].sort((left, right) => left.version - right.version);
  }

  return {
    async preparePackage(uploadPath) {
      validatePackage(uploadPath);
      return gateway.sendDocument({
        chatId: deliveryChatId,
        uploadPath,
        fileName: PACKAGE_FILE_NAME,
      });
    },

    async registerVersion({ orderId, ref, revisionRequestId }) {
      const existing = await repository.listByOrder(orderId);
      const versionNumber =
        existing.reduce((highest, version) => Math.max(highest, version.version), 0) + 1;
      const version: DeliverableVersion = {
        id: idSource.next(),
        orderId,
        version: versionNumber,
        revisionRequestId: revisionRequestId ?? null,
        fileName: ref.fileName,
        telegramChatId: ref.chatId,
        telegramMessageId: ref.messageId,
        telegramFileId: ref.fileId,
        telegramFileUniqueId: ref.fileUniqueId,
        fileSizeBytes: ref.fileSize,
        uploadedAt: clock.now(),
        deliveredAt: null,
      };
      await repository.insert(version);
      return version;
    },

    listVersions,

    async currentVersion(orderId) {
      const versions = await listVersions(orderId);
      return versions.length > 0 ? versions[versions.length - 1] : null;
    },

    async firstDeliveredAt(orderId) {
      const versions = await listVersions(orderId);
      let earliest: Date | null = null;
      for (const version of versions) {
        if (version.deliveredAt === null) continue;
        if (earliest === null || version.deliveredAt.getTime() < earliest.getTime()) {
          earliest = version.deliveredAt;
        }
      }
      return earliest;
    },

    async markDelivered(versionId) {
      const existing = await repository.getById(versionId);
      if (!existing) {
        throw new DomainError("DELIVERABLE_NOT_FOUND", "بستهٔ تحویل یافت نشد.");
      }
      const updated: DeliverableVersion = {
        ...existing,
        deliveredAt: clock.now(),
      };
      await repository.update(updated);
      return updated;
    },
  };
}
