import { describe, expect, it } from "vitest";
import {
  AMOUNT_FIELDS,
  DEGREE_PREFIXES,
  FRESH_VERSION_ONE,
  SPEC_09_DEGREES,
  authRefusal,
  fetchPricesPage,
  getWithSession,
  loginSpec09World,
  parseInputs,
  persianDigits,
} from "./spec-09-ticket-01-harness";

const FRESH_AMOUNTS: Record<(typeof AMOUNT_FIELDS)[number], string> = {
  subspecialty_base: persianDigits(1000),
  clinical_base: persianDigits(900),
  professional_base: persianDigits(800),
  phd_base: persianDigits(800),
  masters_base: persianDigits(700),
  rush_surcharge: persianDigits(150),
  revision_fee: persianDigits(100),
};

describe("spec-09-ticket-01 fresh-install five-Degree editor", () => {
  it("requires a Manager session to open the price editor", async () => {
    const { world } = await loginSpec09World();

    const response = await world.app.inject({
      method: "GET",
      url: "/manager/prices",
      remoteAddress: "203.0.113.10",
    });
    expect(authRefusal(response)).toBe("redirect");
    expect(response.body).not.toContain("form_id");

    const unknown = await getWithSession(
      world.app,
      "/manager/prices",
      "unknown-session-token",
    );
    expect(authRefusal(unknown)).toBe("redirect");
  });

  it("opens at version 1 with all five Degrees in spec order, Persian labels, named prefixes, fresh rates and all enabled", async () => {
    const { world, login } = await loginSpec09World();
    const page = await fetchPricesPage(world, login.rawSessionToken);

    expect(page.response.statusCode).toBe(200);
    expect(page.body).toMatch(/lang=["']fa["']/i);
    expect(page.body).toMatch(/dir=["']rtl["']/i);
    expect(page.body).toContain("نسخهٔ جاری");

    const inputs = parseInputs(page.body);
    for (const field of AMOUNT_FIELDS) {
      const found = inputs[field] ?? [];
      expect(found, `field ${field} must appear exactly once`).toHaveLength(1);
      const input = found[0];
      expect(input.tag, `field ${field} must be a text input`).toMatch(
        /type=["']text["']/i,
      );
      expect(input.tag, `field ${field} must use a numeric keyboard`).toMatch(
        /inputmode=["']numeric["']/i,
      );
      expect(input.value, `field ${field} value`).toBe(FRESH_AMOUNTS[field]);
      expect(input.value).not.toMatch(/[,٬،\s]/);
    }

    const basePositions = SPEC_09_DEGREES.map((entry) => {
      expect(page.body, `missing label ${entry.label}`).toContain(entry.label);
      const position = page.body.indexOf(`name="${entry.prefix}_base"`);
      expect(position, `missing input ${entry.prefix}_base`).toBeGreaterThan(-1);
      return position;
    });
    expect(basePositions).toEqual([...basePositions].sort((a, b) => a - b));

    const labelPositions = SPEC_09_DEGREES.map((entry) => {
      const position = page.body.indexOf(entry.label);
      expect(position, `missing label ${entry.label}`).toBeGreaterThan(-1);
      return position;
    });
    expect(labelPositions).toEqual([...labelPositions].sort((a, b) => a - b));

    for (const prefix of DEGREE_PREFIXES) {
      const radios = inputs[`${prefix}_enabled`] ?? [];
      expect(
        radios.map((radio) => radio.value).sort(),
        `${prefix}_enabled must offer explicit radio values 0 and 1`,
      ).toEqual(["0", "1"]);
      for (const radio of radios) {
        expect(radio.type).toBe("radio");
      }
      const enabled = radios.find((radio) => radio.value === "1");
      const disabled = radios.find((radio) => radio.value === "0");
      expect(enabled?.checked, `${prefix} must start enabled`).toBe(true);
      expect(disabled?.checked, `${prefix} disabled radio must be unchecked`).toBe(
        false,
      );
    }

    expect(page.body).toMatch(/<button[^>]*>\s*انتشار قیمت‌ها\s*<\/button>/i);
    expect(page.body).toMatch(/action=["']\/manager\/prices["']/i);
    expect(page.body).toMatch(/method=["']post["']/i);
    expect(page.form?.formId).toBeTruthy();
    expect(page.form?.formId).not.toBe(page.form?.csrfToken);

    expect(page.body).toContain("راه‌اندازی اولیه");
    expect(page.rows.map((row) => row.version)).toEqual([1]);
    expect(page.rows[0].text).toContain(`نسخهٔ ${persianDigits(1)}`);
    for (const entry of SPEC_09_DEGREES) {
      expect(page.rows[0].text).toContain(entry.label);
    }
    expect(page.rows[0].text).not.toMatch(/غیرفعال/);
    expect(page.rows[0].text).not.toMatch(/در دسترس نیست|نامشخص|ناموجود/);

    const current = await world.pricing.getCurrent();
    expect(current).toMatchObject({
      version: 1,
      subspecialtyBase: FRESH_VERSION_ONE.subspecialtyBase,
      clinicalBase: FRESH_VERSION_ONE.clinicalBase,
      professionalBase: FRESH_VERSION_ONE.professionalBase,
      phdBase: FRESH_VERSION_ONE.phdBase,
      mastersBase: FRESH_VERSION_ONE.mastersBase,
      subspecialtyEnabled: true,
      clinicalEnabled: true,
      professionalEnabled: true,
      phdEnabled: true,
      mastersEnabled: true,
      rushSurcharge: 150,
      revisionFee: 100,
      managerChatId: null,
      formId: null,
    });
    expect(world.pricingRepository.versions.size).toBe(1);
  });
});
