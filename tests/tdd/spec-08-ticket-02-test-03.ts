import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_INVOICE_LIMITS,
  FAKE_INVOICE_LIMITS,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  FakePricingRepository,
  createPricingFor,
  managerFor,
  uuid,
} from "./spec-08-ticket-02-harness";

const VALID = {
  professionalBase: 200,
  clinicalBase: 300,
  rushSurcharge: 20,
  revisionFee: 25,
};

describe("spec-08-ticket-02 Pricing validation and Telegram XTR limits", () => {
  it("rejects nonpositive or odd bases, negative or odd surcharge and nonpositive fee without publication", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository, {
      invoiceLimits: DEFAULT_INVOICE_LIMITS,
    });

    const invalidCases: Array<[string, Partial<typeof VALID>]> = [
      ["professional base zero", { professionalBase: 0 }],
      ["professional base negative", { professionalBase: -2 }],
      ["professional base odd", { professionalBase: 201 }],
      ["clinical base zero", { clinicalBase: 0 }],
      ["clinical base negative", { clinicalBase: -4 }],
      ["clinical base odd", { clinicalBase: 301 }],
      ["negative surcharge", { rushSurcharge: -2 }],
      ["odd surcharge", { rushSurcharge: 3 }],
      ["zero fee", { revisionFee: 0 }],
      ["negative fee", { revisionFee: -5 }],
    ];

    for (const [name, patch] of invalidCases) {
      const before = repository.snapshot();
      await expect(
        pricing.publish(managerFor(), uuid(100), { ...VALID, ...patch }),
        name,
      ).rejects.toMatchObject({ code: "INVALID_PRICE_LIST" });
      expect(repository.snapshot(), name).toEqual(before);
    }
  });

  it("accepts zero surcharge and fee 125 and records the complete new version", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository, {
      invoiceLimits: DEFAULT_INVOICE_LIMITS,
    });
    const formId = uuid(101);

    const published = await pricing.publish(managerFor(), formId, {
      professionalBase: 200,
      clinicalBase: 300,
      rushSurcharge: 0,
      revisionFee: 125,
    });

    expect(published).toMatchObject({
      version: 2,
      professionalBase: 200,
      clinicalBase: 300,
      rushSurcharge: 0,
      revisionFee: 125,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId,
    });
    expect(await pricing.getCurrent()).toEqual(published);
    expect(await pricing.getVersion(2)).toEqual(published);
    expect(await pricing.getVersion(1)).toMatchObject({ version: 1 });
  });

  it("rejects storage and addition overflow", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository, {
      invoiceLimits: { minStars: 1, maxStars: Number.MAX_SAFE_INTEGER },
    });
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    const evenSafe = Number.MAX_SAFE_INTEGER - 1;

    const invalidCases: Array<[string, Partial<typeof VALID>]> = [
      ["unsafe professional base", { professionalBase: unsafe }],
      ["unsafe clinical base", { clinicalBase: unsafe }],
      ["unsafe surcharge", { rushSurcharge: unsafe }],
      ["unsafe fee", { revisionFee: unsafe }],
      [
        "professional base plus surcharge overflow",
        { professionalBase: evenSafe, rushSurcharge: 2 },
      ],
      [
        "clinical base plus surcharge overflow",
        { clinicalBase: evenSafe, rushSurcharge: 2 },
      ],
    ];

    for (const [name, patch] of invalidCases) {
      const before = repository.snapshot();
      await expect(
        pricing.publish(managerFor(), uuid(102), { ...VALID, ...patch }),
        name,
      ).rejects.toMatchObject({ code: "INVALID_PRICE_LIST" });
      expect(repository.snapshot(), name).toEqual(before);
    }
  });

  it("applies inclusive invoice limits to each standard and Rush half and the entire fee, not totals or the surcharge", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository, {
      invoiceLimits: FAKE_INVOICE_LIMITS,
    });

    const published = await pricing.publish(managerFor(), uuid(103), {
      professionalBase: 20,
      clinicalBase: 1000,
      rushSurcharge: 0,
      revisionFee: 500,
    });
    expect(published.version).toBe(2);

    const professionalStandard = await pricing.quoteVersion({
      degree: "professional_doctorate",
      rush: false,
    });
    expect(professionalStandard).toMatchObject({
      version: 2,
      totalStars: 20,
      depositStars: 10,
      finalPaymentStars: 10,
    });
    const clinicalRush = await pricing.quoteVersion({
      degree: "clinical_specialty_doctorate",
      rush: true,
    });
    expect(clinicalRush).toMatchObject({
      version: 2,
      totalStars: 1000,
      depositStars: 500,
      finalPaymentStars: 500,
    });

    const before = repository.snapshot();
    const invalidCases: Array<[string, typeof VALID]> = [
      [
        "base half below minimum",
        {
          professionalBase: 18,
          clinicalBase: 1000,
          rushSurcharge: 0,
          revisionFee: 500,
        },
      ],
      [
        "Rush half above maximum while standard halves fit",
        {
          professionalBase: 20,
          clinicalBase: 1000,
          rushSurcharge: 2,
          revisionFee: 500,
        },
      ],
      [
        "fee above maximum",
        {
          professionalBase: 20,
          clinicalBase: 1000,
          rushSurcharge: 0,
          revisionFee: 501,
        },
      ],
    ];

    for (const [name, prices] of invalidCases) {
      await expect(
        pricing.publish(managerFor(), uuid(104), prices),
        name,
      ).rejects.toMatchObject({ code: "INVALID_PRICE_LIST" });
      expect(repository.snapshot(), name).toEqual(before);
    }
  });

  it("records local ordinary XTR invoice limits and Telegram source on the gateway adapter and validates without network calls", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const telegram: any = await import("../../src/app/adapters/telegram");
      const gateway: any = telegram.createTelegramBotGateway({
        botToken: "123456:TEST-TOKEN",
      });
      const limits =
        gateway.invoiceLimits ??
        telegram.TELEGRAM_INVOICE_LIMITS ??
        telegram.XTR_INVOICE_LIMITS;
      expect(limits).toBeTruthy();
      expect(Number.isInteger(limits.minStars)).toBe(true);
      expect(Number.isInteger(limits.maxStars)).toBe(true);
      expect(limits.minStars).toBeGreaterThan(0);
      expect(limits.maxStars).toBeGreaterThanOrEqual(limits.minStars);
      const source =
        gateway.invoiceLimitsSource ??
        limits.source ??
        telegram.TELEGRAM_INVOICE_LIMITS_SOURCE ??
        telegram.XTR_INVOICE_LIMITS_SOURCE;
      expect(typeof source).toBe("string");
      expect(source).toMatch(/telegram\.org/i);
      expect(source.toLowerCase()).not.toContain("subscription");

      expect(fetchSpy).not.toHaveBeenCalled();

      const repository = new FakePricingRepository();
      const pricing = createPricingFor(repository, {
        invoiceLimits: FAKE_INVOICE_LIMITS,
      });
      await pricing.publish(managerFor(), uuid(105), {
        professionalBase: 20,
        clinicalBase: 1000,
        rushSurcharge: 0,
        revisionFee: 500,
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});