import { describe, expect, it } from "vitest";
import {
  DEGREE_PREFIXES,
  ORDINARY_XTR_LIMITS,
  SPEC_09_DEGREES,
  expectPersianFieldError,
  getPricesForm,
  loginSpec09Ticket02World,
  postPricesRaw,
  validTicket02Entries,
} from "./spec-09-ticket-02-harness";

function allEnabled(value = "1"): Record<string, string> {
  return Object.fromEntries(DEGREE_PREFIXES.map((prefix) => [prefix, value]));
}

function fullAmounts(
  baseOverrides: Record<string, string>,
  rushSurcharge: string,
  revisionFee: string,
): Record<string, string> {
  const amounts: Record<string, string> = {};
  for (const { prefix } of SPEC_09_DEGREES) {
    amounts[`${prefix}_base`] = baseOverrides[prefix] ?? "2";
  }
  amounts.rush_surcharge = rushSurcharge;
  amounts.revision_fee = revisionFee;
  return amounts;
}

async function submit(
  world: any,
  rawSessionToken: string,
  cookie: string,
  amounts: Record<string, string>,
  enabled: Record<string, string> = allEnabled(),
) {
  const { form } = await getPricesForm(world, rawSessionToken);
  return postPricesRaw(
    world,
    validTicket02Entries(form, { amounts, enabled } as any),
    { cookie },
  );
}

describe("spec-09-ticket-02 pricing rules and inclusive ordinary XTR invoice limits", () => {
  it("accepts zero surcharge and odd fees and rejects nonpositive or odd bases, negative or odd surcharge and nonpositive fees with Persian field errors", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const before = world.pricingRepository.snapshot();

    const invalidCases: Array<{
      name: string;
      field: string;
      amounts: Record<string, string>;
      enabled?: Record<string, string>;
    }> = [];

    for (const prefix of DEGREE_PREFIXES) {
      const field = `${prefix}_base`;
      const paused = { ...allEnabled(), [prefix]: "0" };
      for (const value of ["0", "1", "-2"]) {
        invalidCases.push({
          name: `${field} value ${value}`,
          field,
          amounts: fullAmounts({ [prefix]: value }, "0", "125"),
          enabled: paused,
        });
      }
    }
    invalidCases.push(
      {
        name: "odd surcharge",
        field: "rush_surcharge",
        amounts: fullAmounts({}, "3", "125"),
      },
      {
        name: "negative surcharge",
        field: "rush_surcharge",
        amounts: fullAmounts({}, "-2", "125"),
      },
      {
        name: "zero fee",
        field: "revision_fee",
        amounts: fullAmounts({}, "0", "0"),
      },
      {
        name: "negative fee",
        field: "revision_fee",
        amounts: fullAmounts({}, "0", "-5"),
      },
    );

    for (const testCase of invalidCases) {
      const response = await submit(
        world,
        login.rawSessionToken,
        cookie,
        testCase.amounts,
        testCase.enabled,
      );
      expect(response.statusCode, testCase.name).not.toBe(303);
      expect(response.statusCode, testCase.name).toBeLessThan(500);
      expectPersianFieldError(response.body, testCase.field);
      expect(world.pricingRepository.snapshot(), testCase.name).toEqual(before);
    }

    const valid = await submit(
      world,
      login.rawSessionToken,
      cookie,
      fullAmounts({}, "0", "125"),
    );
    expect(valid.statusCode).toBe(303);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 2,
      rushSurcharge: 0,
      revisionFee: 125,
    });
  });

  it("checks base / 2, (base + surcharge) / 2 and the entire fee at and just outside inclusive ordinary XTR limits for every Degree including paused Degrees", async () => {
    expect(ORDINARY_XTR_LIMITS).toEqual({ minStars: 1, maxStars: 10_000 });
    const { world, login, cookie } = await loginSpec09Ticket02World();

    for (const { prefix } of SPEC_09_DEGREES) {
      const baseField = `${prefix}_base`;
      const paused = { ...allEnabled(), [prefix]: "0" };

      const lowerAccepted = await submit(
        world,
        login.rawSessionToken,
        cookie,
        fullAmounts({}, "0", "125"),
        paused,
      );
      expect(lowerAccepted.statusCode, `${baseField} lower inclusive`).toBe(303);
      const afterLower = (await world.pricing.getCurrent()) as unknown as Record<
        string,
        unknown
      >;
      expect(afterLower[`${prefix}Base`]).toBe(2);
      expect(afterLower.rushSurcharge).toBe(0);
      expect(afterLower.revisionFee).toBe(125);

      const upperAccepted = await submit(
        world,
        login.rawSessionToken,
        cookie,
        fullAmounts({ [prefix]: "20000" }, "0", "100"),
        paused,
      );
      expect(upperAccepted.statusCode, `${baseField} upper inclusive`).toBe(303);
      const afterUpper = (await world.pricing.getCurrent()) as unknown as Record<
        string,
        unknown
      >;
      expect(afterUpper[`${prefix}Base`]).toBe(20_000);
      if (prefix === "professional" || prefix === "clinical") {
        const quote = await world.pricing.quoteVersion({
          degree:
            prefix === "professional"
              ? "professional_doctorate"
              : "clinical_specialty_doctorate",
          rush: false,
        });
        expect(quote).toMatchObject({
          totalStars: 20_000,
          depositStars: 10_000,
          finalPaymentStars: 10_000,
        });
      }

      for (const [label, value] of [
        ["just above base limit", "20002"],
        ["below base minimum", "0"],
      ] as const) {
        const beforeRejected = world.pricingRepository.snapshot();
        const rejected = await submit(
          world,
          login.rawSessionToken,
          cookie,
          fullAmounts({ [prefix]: value }, "0", "100"),
          paused,
        );
        expect(rejected.statusCode, `${baseField} ${label}`).not.toBe(303);
        expect(rejected.statusCode, `${baseField} ${label}`).toBeLessThan(500);
        expectPersianFieldError(rejected.body, baseField);
        expect(
          world.pricingRepository.snapshot(),
          `${baseField} ${label}`,
        ).toEqual(beforeRejected);
      }

      const rushUpperAccepted = await submit(
        world,
        login.rawSessionToken,
        cookie,
        fullAmounts({ [prefix]: "19998" }, "2", "100"),
        paused,
      );
      expect(
        rushUpperAccepted.statusCode,
        `${baseField} rush upper inclusive`,
      ).toBe(303);
      const afterRush = (await world.pricing.getCurrent()) as unknown as Record<
        string,
        unknown
      >;
      expect(afterRush[`${prefix}Base`]).toBe(19_998);
      expect(afterRush.rushSurcharge).toBe(2);

      const beforeRushRejected = world.pricingRepository.snapshot();
      const rushRejected = await submit(
        world,
        login.rawSessionToken,
        cookie,
        fullAmounts({ [prefix]: "19998" }, "4", "100"),
        paused,
      );
      expect(
        rushRejected.statusCode,
        `${baseField} rush upper just outside`,
      ).not.toBe(303);
      expect(
        rushRejected.statusCode,
        `${baseField} rush upper just outside`,
      ).toBeLessThan(500);
      expectPersianFieldError(rushRejected.body, "rush_surcharge");
      expect(
        world.pricingRepository.snapshot(),
        `${baseField} rush upper just outside`,
      ).toEqual(beforeRushRejected);
    }

    for (const fee of ["1", "10000"]) {
      const response = await submit(
        world,
        login.rawSessionToken,
        cookie,
        fullAmounts({}, "0", fee),
      );
      expect(response.statusCode, `fee ${fee} inclusive`).toBe(303);
      expect((await world.pricing.getCurrent())?.revisionFee).toBe(Number(fee));
    }

    for (const fee of ["0", "10001"]) {
      const beforeFee = world.pricingRepository.snapshot();
      const response = await submit(
        world,
        login.rawSessionToken,
        cookie,
        fullAmounts({}, "0", fee),
      );
      expect(response.statusCode, `fee ${fee} outside`).not.toBe(303);
      expect(response.statusCode, `fee ${fee} outside`).toBeLessThan(500);
      expectPersianFieldError(response.body, "revision_fee");
      expect(world.pricingRepository.snapshot(), `fee ${fee} outside`).toEqual(
        beforeFee,
      );
    }
  });

  it("rejects storage and addition overflow with Persian field errors and no publication", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World({
      invoiceLimits: { minStars: 1, maxStars: Number.MAX_SAFE_INTEGER },
    });
    const before = world.pricingRepository.snapshot();

    const storageOverflow = await submit(
      world,
      login.rawSessionToken,
      cookie,
      fullAmounts({ phd: "9007199254740992" }, "0", "100"),
    );
    expect(storageOverflow.statusCode).not.toBe(303);
    expect(storageOverflow.statusCode).toBeLessThan(500);
    expectPersianFieldError(storageOverflow.body, "phd_base");
    expect(world.pricingRepository.snapshot()).toEqual(before);

    const additionOverflow = await submit(
      world,
      login.rawSessionToken,
      cookie,
      fullAmounts({ phd: "9007199254740990" }, "2", "100"),
    );
    expect(additionOverflow.statusCode).not.toBe(303);
    expect(additionOverflow.statusCode).toBeLessThan(500);
    expectPersianFieldError(additionOverflow.body, "rush_surcharge");
    expect(world.pricingRepository.snapshot()).toEqual(before);
  });
});
