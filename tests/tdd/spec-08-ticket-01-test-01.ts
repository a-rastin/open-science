import { describe, expect, it } from "vitest";
import {
  FakePricingRepository,
  SEEDED_PUBLISHED_AT,
  createPricingFor,
} from "./spec-08-ticket-01-harness";

describe("spec-08-ticket-01 Pricing version 1 readback", () => {
  it("reads the seeded version 1 rates and the current pointer through Pricing", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository);

    const current = await pricing.getCurrent();
    expect(current).toEqual({
      version: 1,
      professionalBase: 800,
      clinicalBase: 1000,
      rushSurcharge: 150,
      revisionFee: 100,
      publishedAt: SEEDED_PUBLISHED_AT,
      managerChatId: null,
      formId: null,
    });

    expect(await pricing.getVersion(1)).toEqual(current);
    expect(await pricing.getVersion(2)).toBeNull();
  });

  it("returns null when the current pointer is missing instead of substituting initial rates", async () => {
    const repository = new FakePricingRepository();
    repository.setCurrent(null);
    const pricing = createPricingFor(repository);

    expect(await pricing.getCurrent()).toBeNull();
    // History remains readable even when the pointer is absent.
    expect((await pricing.getVersion(1))?.version).toBe(1);
  });

  it("keeps version 1 as the only un-attributed seed when later versions carry a Manager and form ID", async () => {
    const repository = new FakePricingRepository();
    repository.seedVersion({
      version: 2,
      professionalBase: 900,
      clinicalBase: 1000,
      rushSurcharge: 150,
      revisionFee: 125,
      publishedAt: new Date("2026-02-10T12:00:00.000Z"),
      managerChatId: "700001",
      formId: "00000000-0000-4000-8000-000000000901",
    });
    const pricing = createPricingFor(repository);

    expect(await pricing.getCurrent()).toMatchObject({
      version: 1,
      managerChatId: null,
      formId: null,
    });
    expect(await pricing.getVersion(2)).toMatchObject({
      version: 2,
      professionalBase: 900,
      revisionFee: 125,
      managerChatId: "700001",
      formId: "00000000-0000-4000-8000-000000000901",
    });
  });
});
