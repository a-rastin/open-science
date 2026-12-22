import { describe, expect, it } from "vitest";
import { createPricing } from "../../src/modules/ordering/index";

describe("spec-02-ticket-01 Pricing", () => {
  const pricing = createPricing();

  const cases = [
    ["professional_doctorate", false, 800, 400, 400],
    ["professional_doctorate", true, 950, 475, 475],
    ["clinical_specialty_doctorate", false, 1000, 500, 500],
    ["clinical_specialty_doctorate", true, 1150, 575, 575],
  ] as const;

  for (const [degree, rush, totalStars, depositStars, finalPaymentStars] of cases) {
    it(`quotes ${degree} with rush=${rush} as ${totalStars} total and equal halves of ${depositStars}`, () => {
      const quote = pricing.quote({ degree, rush });

      expect(quote).toEqual({ totalStars, depositStars, finalPaymentStars });
      expect(Number.isInteger(quote.totalStars)).toBe(true);
      expect(Number.isInteger(quote.depositStars)).toBe(true);
      expect(Number.isInteger(quote.finalPaymentStars)).toBe(true);
      expect(quote.depositStars).toBe(quote.finalPaymentStars);
      expect(quote.depositStars).toBeGreaterThan(0);
      expect(quote.depositStars + quote.finalPaymentStars).toBe(quote.totalStars);
    });
  }

  it("returns only the four version 1 whole-Star totals when both Degrees and Rush choices are swept", () => {
    const totals = new Set<number>();
    for (const degree of ["professional_doctorate", "clinical_specialty_doctorate"] as const) {
      for (const rush of [false, true]) {
        totals.add(pricing.quote({ degree, rush }).totalStars);
      }
    }

    expect([...totals].sort((a, b) => a - b)).toEqual([800, 950, 1000, 1150]);
  });
});
