import { describe, expect, it } from "vitest";
import {
  AMOUNT_FIELDS,
  DEFAULT_IP,
  DEGREE_PREFIXES,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  SPEC_09_DEGREES,
  UUID_PATTERN,
  authRefusal,
  expectNoPublication,
  expectPersianFieldError,
  fieldErrorTexts,
  followRedirect,
  getPricesForm,
  getWithSession,
  header,
  loginSpec09Ticket02World,
  parseHistoryRows,
  postPricesRaw,
  stripTags,
  validTicket02Entries,
} from "./spec-09-ticket-02-harness";

type Entries = Array<[string, string]>;

function removeField(entries: Entries, field: string): Entries {
  return entries.filter(([name]) => name !== field);
}

function replaceField(entries: Entries, field: string, value: string): Entries {
  return entries.map(([name, current]) =>
    name === field ? [name, value] : [name, current],
  );
}

describe("spec-09-ticket-02 manager dashboard access and submitted field contract", () => {
  it("requires an authenticated Manager session and the session CSRF token, leaving history and pointer unchanged", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const before = world.pricingRepository.snapshot();

    const unauthenticatedGet = await world.app.inject({
      method: "GET",
      url: "/manager/prices",
      remoteAddress: DEFAULT_IP,
    });
    expect(authRefusal(unauthenticatedGet)).toBe("redirect");
    expect(unauthenticatedGet.body).not.toContain("form_id");

    const { form } = await getPricesForm(world, login.rawSessionToken);
    const unauthenticatedPost = await postPricesRaw(
      world,
      validTicket02Entries(form),
    );
    expect(authRefusal(unauthenticatedPost)).toBe("redirect");
    expect(world.pricingRepository.snapshot()).toEqual(before);

    const unknownGet = await getWithSession(
      world.app,
      "/manager/prices",
      "unknown-session-token",
    );
    expect(authRefusal(unknownGet)).toBe("redirect");
    expect(world.pricingRepository.snapshot()).toEqual(before);

    const expired = await loginSpec09Ticket02World();
    const expiredForm = await getPricesForm(
      expired.world,
      expired.login.rawSessionToken,
    );
    expired.world.clock.advanceMs(604800 * 1000 + 1);
    const expiredGet = await getWithSession(
      expired.world.app,
      "/manager/prices",
      expired.login.rawSessionToken,
    );
    expect(authRefusal(expiredGet)).toBe("redirect");
    const expiredPost = await postPricesRaw(
      expired.world,
      validTicket02Entries(expiredForm.form),
      { cookie: expired.cookie },
    );
    expect(authRefusal(expiredPost)).toBe("redirect");
    expectNoPublication(expired.world.pricingRepository);

    const other = await loginSpec09Ticket02World();
    const otherForm = await getPricesForm(
      other.world,
      other.login.rawSessionToken,
    );
    for (const csrf of [
      undefined,
      "",
      "wrong-csrf-token",
      otherForm.form.csrfToken,
    ]) {
      const fresh = await getPricesForm(world, login.rawSessionToken);
      let entries = removeField(validTicket02Entries(fresh.form), "csrf_token");
      if (csrf !== undefined) entries = [...entries, ["csrf_token", csrf]];
      const response = await postPricesRaw(world, entries, { cookie });
      expect(response.statusCode).not.toBe(303);
      expect(response.statusCode).toBeLessThan(500);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expect(world.pricingRepository.snapshot()).toEqual(before);
    }
  });

  it("renders numeric-keyboard amount fields, explicit 0/1 radios once, fresh form identifiers and no actor field", async () => {
    const { world, login } = await loginSpec09Ticket02World();
    const { page, form } = await getPricesForm(world, login.rawSessionToken);

    expect(page.statusCode).toBe(200);
    expect(form.formId).toMatch(UUID_PATTERN);
    expect(form.csrfToken).toBeTruthy();
    expect(form.formId).not.toBe(form.csrfToken);
    expect(form.inputs.manager_chat_id).toBeUndefined();

    for (const field of AMOUNT_FIELDS) {
      const inputs = form.inputs[field] ?? [];
      expect(inputs, `input ${field} must appear once`).toHaveLength(1);
      expect(inputs[0].tag).toMatch(/type=["']text["']/i);
      expect(inputs[0].tag).toMatch(/inputmode=["']numeric["']/i);
      expect(inputs[0].value).toBeTruthy();
      expect(inputs[0].value).not.toMatch(/[,٬،\s]/);
    }
    expect((page.body.match(/ستاره/g) ?? []).length).toBeGreaterThanOrEqual(7);

    for (const { prefix } of SPEC_09_DEGREES) {
      const radios = form.inputs[`${prefix}_enabled`] ?? [];
      expect(radios.map((radio) => radio.value).sort()).toEqual(["0", "1"]);
      for (const radio of radios) expect(radio.type).toBe("radio");
      expect(form.enabled[prefix].value).toBe("1");
    }
  });

  it("rejects a legacy four-field submission that omits the five Degree bases and enabled switches", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const { form } = await getPricesForm(world, login.rawSessionToken);
    const before = world.pricingRepository.snapshot();

    const legacyEntries: Entries = [
      ["form_id", form.formId],
      ["csrf_token", form.csrfToken],
      ["professional_base", form.amounts.professional_base],
      ["clinical_base", form.amounts.clinical_base],
      ["rush_surcharge", form.amounts.rush_surcharge],
      ["revision_fee", form.amounts.revision_fee],
    ];
    const response = await postPricesRaw(world, legacyEntries, { cookie });

    expect(response.statusCode).not.toBe(303);
    expect(response.statusCode).toBeLessThan(500);
    expect(header(response, "content-type")).toMatch(/text\/html/i);
    expect(response.body).toMatch(/[\u0600-\u06FF]/);
    expect(world.pricingRepository.snapshot()).toEqual(before);
    expectNoPublication(world.pricingRepository);
  });

  it("requires every amount and enabled field plus form_id and csrf_token exactly once and rejects unexpected fields", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const cases: Array<{
      name: string;
      field?: string;
      mutate: (entries: Entries, form: Awaited<ReturnType<typeof getPricesForm>>["form"]) => Entries;
    }> = [];

    for (const field of AMOUNT_FIELDS) {
      cases.push({
        name: `missing ${field}`,
        field,
        mutate: (entries) => removeField(entries, field),
      });
      cases.push({
        name: `duplicate ${field}`,
        field,
        mutate: (entries) => [...entries, [field, "200"]],
      });
    }
    for (const prefix of DEGREE_PREFIXES) {
      const field = `${prefix}_enabled`;
      cases.push({
        name: `missing ${field}`,
        field,
        mutate: (entries) => removeField(entries, field),
      });
      cases.push({
        name: `duplicate ${field}`,
        field,
        mutate: (entries) => [...entries, [field, "1"]],
      });
    }
    cases.push(
      {
        name: "missing form_id",
        mutate: (entries) => removeField(entries, "form_id"),
      },
      {
        name: "invalid form_id",
        mutate: (entries) => replaceField(entries, "form_id", "not-a-uuid"),
      },
      {
        name: "duplicate form_id",
        mutate: (entries, form) => [...entries, ["form_id", form.formId]],
      },
      {
        name: "missing csrf_token",
        mutate: (entries) => removeField(entries, "csrf_token"),
      },
      {
        name: "duplicate csrf_token",
        mutate: (entries, form) => [...entries, ["csrf_token", form.csrfToken]],
      },
      {
        name: "unexpected field",
        mutate: (entries) => [...entries, ["unexpected_field", "1"]],
      },
      {
        name: "submitted actor field",
        mutate: (entries) => [...entries, ["manager_chat_id", "900999"]],
      },
    );

    const before = world.pricingRepository.snapshot();
    for (const testCase of cases) {
      const { form } = await getPricesForm(world, login.rawSessionToken);
      const entries = testCase.mutate(validTicket02Entries(form), form);
      const response = await postPricesRaw(world, entries, { cookie });

      expect(response.statusCode, testCase.name).not.toBe(303);
      expect(response.statusCode, testCase.name).toBeLessThan(500);
      expect(header(response, "content-type"), testCase.name).toMatch(/text\/html/i);
      expect(response.body, testCase.name).toMatch(/[\u0600-\u06FF]/);
      if (testCase.field) {
        expectPersianFieldError(response.body, testCase.field);
      }
      expect(world.pricingRepository.snapshot(), testCase.name).toEqual(before);
    }
  });

  it("requires explicit 0/1 radio values and rejects any other switch value", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const before = world.pricingRepository.snapshot();

    for (const prefix of DEGREE_PREFIXES) {
      const field = `${prefix}_enabled`;
      for (const value of ["2", "-1", "true", "false", "01", "yes", " "]) {
        const { form } = await getPricesForm(world, login.rawSessionToken);
        const entries = replaceField(
          validTicket02Entries(form),
          field,
          value,
        );
        const response = await postPricesRaw(world, entries, { cookie });
        expect(response.statusCode, `${field}=${value}`).not.toBe(303);
        expect(response.statusCode, `${field}=${value}`).toBeLessThan(500);
        expectPersianFieldError(response.body, field);
        expect(world.pricingRepository.snapshot(), `${field}=${value}`).toEqual(
          before,
        );
      }
    }
  });

  it("normalizes mixed ASCII, Persian and Arabic-Indic digits and rejects malformed amounts with Persian field errors", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const before = world.pricingRepository.snapshot();
    const malformed = [
      "",
      "   ",
      " 800",
      "800 ",
      "8 00",
      "+800",
      "-800",
      "800,000",
      "۸۰۰٬۰۰۰",
      "800.0",
      "8e2",
      "9007199254740992",
    ];

    for (const field of AMOUNT_FIELDS) {
      for (const value of malformed) {
        const { form } = await getPricesForm(world, login.rawSessionToken);
        const entries = replaceField(
          validTicket02Entries(form),
          field,
          value,
        );
        const response = await postPricesRaw(world, entries, { cookie });
        expect(response.statusCode, `${field}=${JSON.stringify(value)}`).not.toBe(
          303,
        );
        expect(
          response.statusCode,
          `${field}=${JSON.stringify(value)}`,
        ).toBeLessThan(500);
        expect(response.body).toMatch(/[\u0600-\u06FF]/);
        expectPersianFieldError(response.body, field);
        expect(
          world.pricingRepository.snapshot(),
          `${field}=${JSON.stringify(value)}`,
        ).toEqual(before);
      }
    }

    const { form } = await getPricesForm(world, login.rawSessionToken);
    const response = await postPricesRaw(
      world,
      validTicket02Entries(form, {
        amounts: {
          subspecialty_base: "۱0٠0",
          clinical_base: "٩00",
          professional_base: "8٠0",
          phd_base: "۸00",
          masters_base: "٧0٠",
          rush_surcharge: "١٥0",
          revision_fee: "١٢۵",
        },
      }),
      { cookie },
    );

    expect(response.statusCode).toBe(303);
    const current = await world.pricing.getCurrent();
    expect(current).toMatchObject({
      version: 2,
      subspecialtyBase: 1000,
      clinicalBase: 900,
      professionalBase: 800,
      phdBase: 800,
      mastersBase: 700,
      rushSurcharge: 150,
      revisionFee: 125,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId: form.formId,
    });
  });

  it("shows Persian calculation field errors for invalid pricing without publishing, even for paused Degrees", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const before = world.pricingRepository.snapshot();

    const cases: Array<{
      name: string;
      field: string;
      amounts?: Record<string, string>;
      enabled?: Record<string, string>;
    }> = [
      {
        name: "odd PhD base",
        field: "phd_base",
        amounts: { phd_base: "801" },
      },
      {
        name: "zero base on paused Masters",
        field: "masters_base",
        amounts: { masters_base: "0" },
        enabled: { masters: "0" },
      },
      {
        name: "odd surcharge",
        field: "rush_surcharge",
        amounts: { rush_surcharge: "3" },
      },
      {
        name: "negative surcharge",
        field: "rush_surcharge",
        amounts: { rush_surcharge: "-2" },
      },
      {
        name: "zero fee",
        field: "revision_fee",
        amounts: { revision_fee: "0" },
      },
      {
        name: "negative fee",
        field: "revision_fee",
        amounts: { revision_fee: "-5" },
      },
    ];

    for (const testCase of cases) {
      const { form } = await getPricesForm(world, login.rawSessionToken);
      const response = await postPricesRaw(
        world,
        validTicket02Entries(form, {
          amounts: testCase.amounts as any,
          enabled: testCase.enabled as any,
        }),
        { cookie },
      );
      expect(response.statusCode, testCase.name).not.toBe(303);
      expect(response.statusCode, testCase.name).toBeLessThan(500);
      expectPersianFieldError(response.body, testCase.field);
      expect(world.pricingRepository.snapshot(), testCase.name).toEqual(before);
    }

    const { form } = await getPricesForm(world, login.rawSessionToken);
    const oddBaseResponse = await postPricesRaw(
      world,
      validTicket02Entries(form, { amounts: { phd_base: "801" } }),
      { cookie },
    );
    expect(fieldErrorTexts(oddBaseResponse.body, "phd_base").join(" ")).toContain(
      "مبلغ پایه باید عددی زوج و بزرگ‌تر از صفر باشد.",
    );
    expectNoPublication(world.pricingRepository);
  });

  it("leaves history and pointer unchanged when a publication transaction fails", async () => {
    const { world, login, cookie } = await loginSpec09Ticket02World();
    const before = world.pricingRepository.snapshot();

    for (const failure of ["before", "afterInsert"] as const) {
      const { form } = await getPricesForm(world, login.rawSessionToken);
      world.pricingRepository.failNextCommit = failure;
      let caught: unknown = null;
      try {
        await postPricesRaw(world, validTicket02Entries(form), { cookie });
      } catch (error) {
        caught = error;
      }
      expect(caught, `failure ${failure} must surface`).toBeTruthy();
      expect(world.pricingRepository.failNextCommit).toBeNull();
      expect(world.pricingRepository.snapshot(), failure).toEqual(before);

      const page = await getWithSession(
        world.app,
        "/manager/prices",
        login.rawSessionToken,
      );
      expect(page.statusCode).toBe(200);
      expect(parseHistoryRows(page.body ?? "").map((row) => row.version)).toEqual([
        1,
      ]);
      expect(stripTags(page.body ?? "")).toContain("نسخهٔ جاری: ۱");
    }

    const { form } = await getPricesForm(world, login.rawSessionToken);
    const success = await postPricesRaw(
      world,
      validTicket02Entries(form, { amounts: { phd_base: "۹۰۰" } }),
      { cookie },
    );
    expect(success.statusCode).toBe(303);
    const followed = await followRedirect(world.app, success, login.rawSessionToken);
    expect(followed.statusCode).toBe(200);
    expect((await world.pricing.getCurrent())?.version).toBe(2);
  });
});
