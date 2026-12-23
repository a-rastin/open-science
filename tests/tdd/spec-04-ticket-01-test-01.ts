import { afterEach, describe, expect, it } from "vitest";
import { join } from "node:path";
import {
  DELIVERY_CHAT_ID,
  PACKAGE_FILE_NAME,
  REQUIRED_PACKAGE_FILES,
  cleanupCreatedTempDirs,
  createDeliverablesRuntime,
  expectDomainCode,
  validPackageEntries,
  writeZipFixture,
} from "./spec-04-ticket-01-harness";

afterEach(cleanupCreatedTempDirs);

function fixtureWithEntryNamed(name: string, replacement: string) {
  return validPackageEntries().map((entry) =>
    entry.name === name ? { ...entry, name: replacement } : entry,
  );
}

describe("spec-04-ticket-01 Deliverables.preparePackage package validation and relay", () => {
  it("accepts a valid package with extra entries, relays its upload path to the private delivery chat, and writes no metadata", async () => {
    const runtime = createDeliverablesRuntime();
    const { path, bytes } = writeZipFixture(
      runtime.tempDir,
      PACKAGE_FILE_NAME,
      validPackageEntries({
        extra: [
          { name: "notes/readme.txt", data: "extra notes" },
          { name: "extra.txt", data: "ignored" },
        ],
      }),
    );

    const ref = await runtime.deliverables.preparePackage(path);

    expect(runtime.repository.all()).toEqual([]);
    expect(runtime.gateway.uploadCalls).toHaveLength(1);
    expect(runtime.gateway.uploadCalls[0]).toMatchObject({
      chatId: DELIVERY_CHAT_ID,
      uploadPath: path,
      fileName: PACKAGE_FILE_NAME,
    });
    expect(ref).toMatchObject({
      chatId: DELIVERY_CHAT_ID,
      messageId: expect.any(Number),
      fileId: expect.any(String),
      fileUniqueId: expect.any(String),
      fileName: PACKAGE_FILE_NAME,
      fileSize: bytes.length,
    });
    expect(runtime.gateway.documents).toContainEqual(ref);
    expect(runtime.gateway.deletedMessages).toEqual([]);
  });

  for (const missing of REQUIRED_PACKAGE_FILES) {
    it(`rejects an archive missing ${missing} with PACKAGE_INVALID, a Persian message, no relay, and no metadata`, async () => {
      const runtime = createDeliverablesRuntime();
      const { path } = writeZipFixture(
        runtime.tempDir,
        PACKAGE_FILE_NAME,
        validPackageEntries({ omit: [missing] }),
      );

      await expectDomainCode(
        runtime.deliverables.preparePackage(path),
        "PACKAGE_INVALID",
      );

      expect(runtime.repository.all()).toEqual([]);
      expect(runtime.gateway.uploadCalls).toEqual([]);
      expect(runtime.gateway.documents).toEqual([]);
    });
  }

  const wrongShapeCases: Array<{ label: string; entries: ReturnType<typeof validPackageEntries> }> = [
    {
      label: "a wrong-case required name",
      entries: fixtureWithEntryNamed("proposal.pdf", "Proposal.pdf"),
    },
    {
      label: "a required entry only nested outside the archive root",
      entries: fixtureWithEntryNamed("proposal.pdf", "nested/proposal.pdf"),
    },
    {
      label: "an extra prefix on a required root name",
      entries: fixtureWithEntryNamed("proposal.docx", "proposal.docx.bak"),
    },
  ];

  for (const testCase of wrongShapeCases) {
    it(`rejects an archive with ${testCase.label} as PACKAGE_INVALID without relaying or storing metadata`, async () => {
      const runtime = createDeliverablesRuntime();
      const { path } = writeZipFixture(
        runtime.tempDir,
        PACKAGE_FILE_NAME,
        testCase.entries,
      );

      await expectDomainCode(
        runtime.deliverables.preparePackage(path),
        "PACKAGE_INVALID",
      );

      expect(runtime.repository.all()).toEqual([]);
      expect(runtime.gateway.uploadCalls).toEqual([]);
    });
  }

  it("rejects unreadable or corrupt archive bytes as PACKAGE_INVALID without relaying or storing metadata", async () => {
    const runtime = createDeliverablesRuntime();
    const corrupted = writeZipFixture(runtime.tempDir, "corrupt.zip", [], {
      bytes: Buffer.from("this is not a zip archive", "utf8"),
    });
    const empty = writeZipFixture(runtime.tempDir, "empty.zip", [], {
      bytes: Buffer.alloc(0),
    });
    const missingPath = join(runtime.tempDir, "does-not-exist.zip");

    for (const path of [corrupted.path, empty.path, missingPath]) {
      await expectDomainCode(
        runtime.deliverables.preparePackage(path),
        "PACKAGE_INVALID",
      );
    }

    expect(runtime.repository.all()).toEqual([]);
    expect(runtime.gateway.uploadCalls).toEqual([]);
  });

  it("rejects an encrypted archive even when all required root entries are named correctly", async () => {
    const runtime = createDeliverablesRuntime();
    const { path } = writeZipFixture(
      runtime.tempDir,
      PACKAGE_FILE_NAME,
      validPackageEntries({ encrypted: "proposal.pdf" }),
    );

    await expectDomainCode(
      runtime.deliverables.preparePackage(path),
      "PACKAGE_INVALID",
    );

    expect(runtime.repository.all()).toEqual([]);
    expect(runtime.gateway.uploadCalls).toEqual([]);
  });
});
