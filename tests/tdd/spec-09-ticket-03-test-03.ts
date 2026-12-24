import { describe, expect, it } from "vitest";
import {
  DEGREE_PREFIXES,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  getPricesForm,
  getWithSession,
  loginSpec09Ticket03World,
  parseHistoryRows,
  postPricesRaw,
  validTicket02Entries,
} from "./spec-09-ticket-03-harness";

describe("spec-09-ticket-03 serialized price publication", () => {
  it("serializes concurrent identical submissions into one publication and returns the same saved version to both", async () => {
    const { world, login, cookie } = await loginSpec09Ticket03World();
    const { form } = await getPricesForm(world, login.rawSessionToken);
    const entries = validTicket02Entries(form, {
      amounts: { phd_base: "900" },
    });
    world.pricingRepository.replayHoldCount = 2;

    const results = await Promise.allSettled([
      postPricesRaw(world, entries, { cookie }),
      postPricesRaw(world, entries, { cookie }),
    ]);
    for (const [index, result] of results.entries()) {
      expect(
        result.status,
        `identical submission ${index + 1} must finish without error`,
      ).toBe("fulfilled");
      if (result.status !== "fulfilled") continue;
      expect(result.value.statusCode).toBe(303);
      expect(result.value.headers.location).toContain("saved=2");
    }

    const snapshot = world.pricingRepository.snapshot();
    expect(snapshot.versions.size).toBe(2);
    expect(snapshot.currentVersion).toBe(2);
    expect(snapshot.versions.get(2)).toMatchObject({
      version: 2,
      phdBase: 900,
      formId: form.formId,
      managerChatId: MANAGER_CHAT_ID,
      publishedAt: PRICE_NOW,
    });

    const page = await getWithSession(
      world.app,
      "/manager/prices",
      login.rawSessionToken,
    );
    expect(page.statusCode).toBe(200);
    expect(parseHistoryRows(page.body ?? "").map((row) => row.version)).toEqual([
      2, 1,
    ]);
  });

  it("serializes concurrent fresh-UUID saves so every whole list appends without losing a version", async () => {
    const { world, login, cookie } = await loginSpec09Ticket03World();
    const { form: formA } = await getPricesForm(world, login.rawSessionToken);
    const { form: formB } = await getPricesForm(world, login.rawSessionToken);

    const entriesA = validTicket02Entries(formA, {
      amounts: { phd_base: "900" },
    });
    const entriesB = validTicket02Entries(formB, {
      amounts: { phd_base: "940", clinical_base: "920" },
      enabled: { masters: "0" },
    });
    world.pricingRepository.replayHoldCount = 2;

    const results = await Promise.allSettled([
      postPricesRaw(world, entriesA, { cookie }),
      postPricesRaw(world, entriesB, { cookie }),
    ]);
    for (const [index, result] of results.entries()) {
      expect(
        result.status,
        `fresh submission ${index + 1} must finish without error`,
      ).toBe("fulfilled");
      if (result.status !== "fulfilled") continue;
      expect(result.value.statusCode).toBe(303);
      expect(result.value.headers.location).toMatch(/saved=[23]/);
    }

    const snapshot = world.pricingRepository.snapshot();
    expect(snapshot.versions.size).toBe(3);
    expect(snapshot.currentVersion).toBe(3);
    const published = [snapshot.versions.get(2), snapshot.versions.get(3)];
    for (const row of published) {
      expect(row).toMatchObject({
        subspecialtyBase: 1000,
        professionalBase: 800,
        mastersBase: 700,
        rushSurcharge: 150,
        revisionFee: 100,
      });
    }
    expect(new Set(published.map((row) => row?.version))).toEqual(
      new Set([2, 3]),
    );
    expect(published).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          phdBase: 900,
          clinicalBase: 900,
          mastersEnabled: true,
          formId: formA.formId,
        }),
        expect.objectContaining({
          phdBase: 940,
          clinicalBase: 920,
          mastersEnabled: false,
          formId: formB.formId,
        }),
      ]),
    );

    const page = await getWithSession(
      world.app,
      "/manager/prices",
      login.rawSessionToken,
    );
    expect(parseHistoryRows(page.body ?? "").map((row) => row.version)).toEqual([
      3, 2, 1,
    ]);
  });
});
