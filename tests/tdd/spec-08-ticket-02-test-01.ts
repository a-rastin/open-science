import { describe, expect, it } from "vitest";
import {
  DEFAULT_IP,
  SESSION_COOKIE,
  UUID_PATTERN,
  PRICE_AMOUNT_FIELDS,
  createPriceWorld,
  expectNoPublication,
  getPricesForm,
  loginPriceWorld,
  postPricesRaw,
  uuid,
  validPriceEntries,
} from "./spec-08-ticket-02-harness";
import {
  authRefusal,
  getWithSession,
  header,
} from "./spec-03-ticket-02-harness";

const PRICE_LABELS = {
  professional_base: "دکتری حرفه‌ای",
  clinical_base: "دکتری تخصصی بالینی",
  rush_surcharge: "هزینهٔ اضافی سفارش فوری",
  revision_fee: "هزینهٔ بازنگری",
} as const;

const INITIAL_VALUES = {
  professional_base: "۸۰۰",
  clinical_base: "۱۰۰۰",
  rush_surcharge: "۱۵۰",
  revision_fee: "۱۰۰",
} as const;

describe("spec-08-ticket-02 manager price editor access and rendering", () => {
  it("requires a Manager session for GET and POST /manager/prices", async () => {
    const world = createPriceWorld();

    const getResponse = await world.app.inject({
      method: "GET",
      url: "/manager/prices",
      remoteAddress: DEFAULT_IP,
    });
    expect(authRefusal(getResponse)).toBe("redirect");
    expect(getResponse.body).not.toContain("csrf_token");

    const postResponse = await postPricesRaw(world, [
      ["form_id", uuid(901)],
      ["csrf_token", "any-token"],
      ["professional_base", "200"],
      ["clinical_base", "300"],
      ["rush_surcharge", "20"],
      ["revision_fee", "25"],
    ]);
    expect(authRefusal(postResponse)).toBe("redirect");
    expect(postResponse.body).not.toContain("csrf_token");

    const unknown = await getWithSession(
      world.app,
      "/manager/prices",
      "unknown-session-token",
    );
    expect(authRefusal(unknown)).toBe("redirect");

    expectNoPublication(world.pricingRepository);
  });

  it("rejects an expired session and never publishes from it", async () => {
    const { world, login } = await loginPriceWorld();
    const { form } = await getPricesForm(world, login.rawSessionToken);
    world.clock.advanceMs(604800 * 1000 + 1);

    const expiredGet = await getWithSession(
      world.app,
      "/manager/prices",
      login.rawSessionToken,
    );
    expect(authRefusal(expiredGet)).toBe("redirect");

    const expiredPost = await postPricesRaw(
      world,
      [
        ["form_id", form.formId],
        ["csrf_token", form.csrfToken],
        ["professional_base", "200"],
        ["clinical_base", "300"],
        ["rush_surcharge", "20"],
        ["revision_fee", "25"],
      ],
      { cookie: `${SESSION_COOKIE}=${login.rawSessionToken}` },
    );
    expect(authRefusal(expiredPost)).toBe("redirect");
    expectNoPublication(world.pricingRepository);
  });

  it("links قیمت‌ها from dashboard navigation", async () => {
    const { world, login } = await loginPriceWorld();
    const ordersPage = await getWithSession(
      world.app,
      "/manager/orders",
      login.rawSessionToken,
    );
    expect(ordersPage.statusCode).toBe(200);
    expect(ordersPage.body).toMatch(
      /href=["']\/manager\/prices["'][^>]*>\s*قیمت‌ها\s*<\/a>/i,
    );

    const pricesPage = await getWithSession(
      world.app,
      "/manager/prices",
      login.rawSessionToken,
    );
    expect(pricesPage.statusCode).toBe(200);
    expect(pricesPage.body).toContain("قیمت‌ها");
  });

  it("requires the session CSRF token for POST /manager/prices", async () => {
    const { world, login, cookie } = await loginPriceWorld();
    const { form } = await getPricesForm(world, login.rawSessionToken);
    const otherLogin = await loginPriceWorld();
    const otherForm = await getPricesForm(
      otherLogin.world,
      otherLogin.login.rawSessionToken,
    );

    for (const csrf of [
      undefined,
      "",
      "wrong-csrf-token",
      otherForm.form.csrfToken,
    ]) {
      const entries = validPriceEntries(form, {
        professional_base: "200",
        clinical_base: "300",
        rush_surcharge: "20",
        revision_fee: "25",
      }).filter(([name]) => name !== "csrf_token");
      if (csrf !== undefined) entries.push(["csrf_token", csrf]);

      const response = await postPricesRaw(world, entries, { cookie });
      expect(response.statusCode).not.toBe(404);
      expect(response.statusCode).toBeLessThan(500);
      expect(response.statusCode).not.toBe(303);
      expect(header(response, "content-type")).toMatch(/text\/html/i);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expectNoPublication(world.pricingRepository);
    }

    const stillLoggedIn = await getWithSession(
      world.app,
      "/manager/prices",
      login.rawSessionToken,
    );
    expect(stillLoggedIn.statusCode).toBe(200);
  });

  it("renders the four exact fields, Persian labels, ستاره units, current Persian digits, numeric text inputs, submit button and fresh form identifiers", async () => {
    const { world, login } = await loginPriceWorld();
    const first = await getPricesForm(world, login.rawSessionToken);
    const second = await getPricesForm(world, login.rawSessionToken);
    const page = first.page;

    expect(page.statusCode).toBe(200);
    expect(header(page, "content-type")).toMatch(/text\/html/i);
    expect(page.body).toMatch(/lang=["']fa["']/i);
    expect(page.body).toMatch(/dir=["']rtl["']/i);
    expect(page.body).toContain("نسخهٔ جاری");

    expect(first.form.formId).toMatch(UUID_PATTERN);
    expect(first.form.csrfToken).toBe(login.csrfToken);
    expect(first.form.formId).not.toBe(first.form.csrfToken);
    expect(second.form.formId).toMatch(UUID_PATTERN);
    expect(second.form.formId).not.toBe(first.form.formId);
    expect(second.form.csrfToken).toBe(login.csrfToken);

    expect((page.body.match(/ستاره/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(page.body).toMatch(
      /<button[^>]*>\s*انتشار قیمت‌ها\s*<\/button>/i,
    );
    expect(page.body).toMatch(/action=["']\/manager\/prices["']/i);
    expect(page.body).toMatch(/method=["']post["']/i);
    expect(page.body).toContain('name="form_id"');
    expect(page.body).toContain('name="csrf_token"');

    for (const field of PRICE_AMOUNT_FIELDS) {
      expect(page.body).toContain(PRICE_LABELS[field]);
      const input = first.form.inputs[field]?.[0];
      expect(input, `missing input ${field}`).toBeTruthy();
      expect(input.tag).toMatch(/type=["']text["']/i);
      expect(input.tag).toMatch(/inputmode=["']numeric["']/i);
      expect(input.value).toBe(INITIAL_VALUES[field]);
      expect(input.value).not.toMatch(/[,٬،\s]/);
    }
  });
});