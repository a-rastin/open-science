import { describe, expect, it } from "vitest";
import {
  PRICE_AMOUNT_FIELDS,
  PRICE_NOW,
  expectNoPublication,
  fieldErrorTexts,
  getPricesForm,
  loginPriceWorld,
  postPricesRaw,
  uuid,
  validPriceEntries,
  type PriceAmountField,
} from "./spec-08-ticket-02-harness";
import { header } from "./spec-03-ticket-02-harness";

const VALID_AMOUNTS = {
  professional_base: "200",
  clinical_base: "300",
  rush_surcharge: "20",
  revision_fee: "25",
} as const;

function expectPersianFieldError(body: string, field: string) {
  const errors = fieldErrorTexts(body, field);
  expect(errors.length, `expected a Persian field error for ${field}`).toBeGreaterThan(0);
  for (const text of errors) {
    expect(text).toMatch(/[\u0600-\u06FF]/);
  }
}

describe("spec-08-ticket-02 dashboard price form validation", () => {
  it("requires exactly one of each amount, form_id and csrf_token and rejects extra fields", async () => {
    const { world, login, cookie } = await loginPriceWorld();

    const cases: Array<{
      name: string;
      mutate: (entries: Array<[string, string]>, formId: string) => Array<[string, string]>;
      field?: string;
    }> = [];

    for (const field of PRICE_AMOUNT_FIELDS) {
      cases.push({
        name: `missing ${field}`,
        field,
        mutate: (entries) => entries.filter(([name]) => name !== field),
      });
      cases.push({
        name: `duplicate ${field}`,
        field,
        mutate: (entries) => [...entries, [field, "250"]],
      });
    }

    cases.push(
      {
        name: "missing form_id",
        mutate: (entries) => entries.filter(([name]) => name !== "form_id"),
      },
      {
        name: "invalid form_id",
        mutate: (entries) =>
          entries.map(([name, value]) =>
            name === "form_id" ? [name, "not-a-uuid"] : [name, value],
          ),
      },
      {
        name: "duplicate form_id",
        mutate: (entries, formId) => [...entries, ["form_id", formId]],
      },
      {
        name: "missing csrf_token",
        mutate: (entries) => entries.filter(([name]) => name !== "csrf_token"),
      },
      {
        name: "duplicate csrf_token",
        mutate: (entries) => {
          const csrf = entries.find(([name]) => name === "csrf_token")?.[1] ?? "";
          return [...entries, ["csrf_token", csrf]];
        },
      },
      {
        name: "extra unknown field",
        mutate: (entries) => [...entries, ["unexpected_field", "1"]],
      },
    );

    for (const testCase of cases) {
      const { form } = await getPricesForm(world, login.rawSessionToken);
      const entries = testCase.mutate(
        validPriceEntries(form, VALID_AMOUNTS),
        form.formId,
      );
      const response = await postPricesRaw(world, entries, { cookie });

      expect(response.statusCode, testCase.name).not.toBe(404);
      expect(response.statusCode, testCase.name).toBeLessThan(500);
      expect(response.statusCode, testCase.name).not.toBe(303);
      expect(header(response, "content-type"), testCase.name).toMatch(/text\/html/i);
      expect(response.body, testCase.name).toMatch(/[\u0600-\u06FF]/);
      if (testCase.field) {
        expectPersianFieldError(response.body, testCase.field);
      }
      expectNoPublication(world.pricingRepository);
    }
  });

  it("rejects empty, whitespace, signed, grouped, fractional, exponential and unsafe values with Persian field errors", async () => {
    const { world, login, cookie } = await loginPriceWorld();

    const malformedValues = [
      "",
      "   ",
      " 200",
      "200 ",
      "2 00",
      "+200",
      "-200",
      "200,000",
      "۲۰۰٬۰۰۰",
      "200.0",
      "2e2",
      "9007199254740992",
    ];

    for (const [index, value] of malformedValues.entries()) {
      const { form } = await getPricesForm(world, login.rawSessionToken);
      const response = await postPricesRaw(
        world,
        validPriceEntries(form, {
          ...VALID_AMOUNTS,
          professional_base: value,
        }),
        { cookie },
      );

      expect(response.statusCode, `value ${JSON.stringify(value)}`).toBeLessThan(500);
      expect(response.statusCode, `value ${JSON.stringify(value)}`).not.toBe(303);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expectPersianFieldError(response.body, "professional_base");
      expectNoPublication(world.pricingRepository);
    }

    const perFieldCases: Array<[PriceAmountField, string]> = [
      ["clinical_base", ""],
      ["rush_surcharge", "+20"],
      ["revision_fee", "2e2"],
    ];
    for (const [field, value] of perFieldCases) {
      const { form } = await getPricesForm(world, login.rawSessionToken);
      const response = await postPricesRaw(
        world,
        validPriceEntries(form, { ...VALID_AMOUNTS, [field]: value }),
        { cookie },
      );
      expect(response.statusCode).toBeLessThan(500);
      expect(response.statusCode).not.toBe(303);
      expectPersianFieldError(response.body, field);
      expectNoPublication(world.pricingRepository);
    }
  });

  it("shows Persian errors by field for odd, zero or nonpositive values without publishing", async () => {
    const { world, login, cookie } = await loginPriceWorld();
    const { form } = await getPricesForm(world, login.rawSessionToken);

    const response = await postPricesRaw(
      world,
      validPriceEntries(form, {
        professional_base: "201",
        clinical_base: "301",
        rush_surcharge: "3",
        revision_fee: "0",
      }),
      { cookie },
    );

    expect(response.statusCode).toBeLessThan(500);
    expect(response.statusCode).not.toBe(303);
    for (const field of PRICE_AMOUNT_FIELDS) {
      expectPersianFieldError(response.body, field);
    }
    const baseErrors = fieldErrorTexts(response.body, "professional_base").join(" ");
    expect(baseErrors).toContain(
      "مبلغ پایه باید عددی زوج و بزرگ‌تر از صفر باشد.",
    );
    expectNoPublication(world.pricingRepository);
  });

  it("normalizes mixed Persian, Arabic-Indic and ASCII digits before publishing", async () => {
    const { world, login, cookie } = await loginPriceWorld();
    const { form } = await getPricesForm(world, login.rawSessionToken);

    const response = await postPricesRaw(
      world,
      validPriceEntries(form, {
        professional_base: "۹0٠",
        clinical_base: "٣۰۰",
        rush_surcharge: "20",
        revision_fee: "۱۲۵",
      }),
      { cookie },
    );

    expect(response.statusCode).toBe(303);
    const current = await world.pricing.getCurrent();
    expect(current).toMatchObject({
      version: 2,
      professionalBase: 900,
      clinicalBase: 300,
      rushSurcharge: 20,
      revisionFee: 125,
      publishedAt: PRICE_NOW,
      managerChatId: "900001",
      formId: form.formId,
    });
  });
});