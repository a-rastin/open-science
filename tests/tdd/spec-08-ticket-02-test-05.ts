import { describe, expect, it } from "vitest";
import {
  MANAGER_CHAT_ID,
  PRICE_NOW,
  fieldErrorTexts,
  followRedirect,
  forbiddenOrders,
  forbiddenRevisions,
  getPricesForm,
  getWithSession,
  header,
  loginPriceWorld,
  persianDigits,
  postPricesRaw,
  uuid,
  validPriceEntries,
  type PriceAmountField,
} from "./spec-08-ticket-02-harness";

const PRICES_A: Record<PriceAmountField, string> = {
  professional_base: "200",
  clinical_base: "300",
  rush_surcharge: "20",
  revision_fee: "25",
};
const PRICES_B: Record<PriceAmountField, string> = {
  professional_base: "400",
  clinical_base: "500",
  rush_surcharge: "40",
  revision_fee: "45",
};
const PRICES_C: Record<PriceAmountField, string> = {
  professional_base: "240",
  clinical_base: "300",
  rush_surcharge: "20",
  revision_fee: "25",
};

describe("spec-08-ticket-02 dashboard price publication flows", () => {
  it("redirects 303 to the editor showing the saved version separately from the current version without touching Orders or Revision Requests", async () => {
    const { world, login, cookie } = await loginPriceWorld({
      orders: forbiddenOrders(),
      revisions: forbiddenRevisions(),
    });
    const { form } = await getPricesForm(world, login.rawSessionToken);

    const response = await postPricesRaw(
      world,
      validPriceEntries(form, PRICES_A),
      { cookie },
    );

    expect(response.statusCode).toBe(303);
    const location = header(response, "location");
    expect(location).toBeTruthy();
    expect(new URL(location!, "http://localhost").pathname).toBe(
      "/manager/prices",
    );

    const followed = await followRedirect(
      world.app,
      response,
      login.rawSessionToken,
    );
    expect(followed.statusCode).toBe(200);
    expect(followed.body).toContain("نسخهٔ ثبت‌شده");
    expect(followed.body).toContain("نسخهٔ جاری");
    expect(followed.body).toMatch(/نسخهٔ ثبت‌شده[\s\S]{0,400}۲/);
    expect(followed.body).toMatch(/نسخهٔ جاری[\s\S]{0,400}۲/);

    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 2,
      professionalBase: 200,
      clinicalBase: 300,
      rushSurcharge: 20,
      revisionFee: 25,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId: form.formId,
    });
    expect(world.gateway.invoiceLinks).toHaveLength(0);
    expect(world.gateway.messages).toHaveLength(0);
  });

  it("keeps stale B current after replaying A in different digits, rejects conflict and publishes identical values under a fresh UUID", async () => {
    const { world, login, cookie } = await loginPriceWorld();
    const { form: formA } = await getPricesForm(world, login.rawSessionToken);
    const { form: formB } = await getPricesForm(world, login.rawSessionToken);

    const saveA = await postPricesRaw(
      world,
      validPriceEntries(formA, PRICES_A),
      { cookie },
    );
    expect(saveA.statusCode).toBe(303);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 2,
      professionalBase: 200,
      clinicalBase: 300,
      rushSurcharge: 20,
      revisionFee: 25,
      formId: formA.formId,
    });

    const saveB = await postPricesRaw(
      world,
      validPriceEntries(formB, PRICES_B),
      { cookie },
    );
    expect(saveB.statusCode).toBe(303);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 3,
      professionalBase: 400,
      clinicalBase: 500,
      rushSurcharge: 40,
      revisionFee: 45,
      formId: formB.formId,
    });

    const replayA = await postPricesRaw(
      world,
      [
        ["form_id", formA.formId],
        ["csrf_token", formA.csrfToken],
        ["professional_base", "٢٠٠"],
        ["clinical_base", "۳00"],
        ["rush_surcharge", "٢0"],
        ["revision_fee", "۲۵"],
      ],
      { cookie },
    );
    expect(replayA.statusCode).toBe(303);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 3,
      professionalBase: 400,
      clinicalBase: 500,
      rushSurcharge: 40,
      revisionFee: 45,
      formId: formB.formId,
    });
    expect(world.pricingRepository.versions.size).toBe(3);

    const replayPage = await followRedirect(
      world.app,
      replayA,
      login.rawSessionToken,
    );
    expect(replayPage.statusCode).toBe(200);
    expect(replayPage.body).toContain("نسخهٔ ثبت‌شده");
    expect(replayPage.body).toContain("نسخهٔ جاری");
    expect(replayPage.body).toMatch(/نسخهٔ ثبت‌شده[\s\S]{0,400}۲/);
    expect(replayPage.body).toMatch(/نسخهٔ جاری[\s\S]{0,400}۳/);
    expect(replayPage.body).toContain(`value="${persianDigits(400)}"`);
    expect(replayPage.body).toContain(`value="${persianDigits(500)}"`);

    const conflict = await postPricesRaw(
      world,
      validPriceEntries(
        { ...formA, csrfToken: formA.csrfToken },
        PRICES_C,
      ),
      { cookie },
    );
    expect(conflict.statusCode).not.toBe(303);
    expect(conflict.statusCode).toBeLessThan(500);
    expect(conflict.body).toMatch(/[\u0600-\u06FF]/);
    expect(world.pricingRepository.versions.size).toBe(3);
    expect(await world.pricing.getCurrent()).toMatchObject({ version: 3 });
    expectNoExtraCommit(world);

    const { form: formC } = await getPricesForm(world, login.rawSessionToken);
    const identical = await postPricesRaw(
      world,
      validPriceEntries(formC, PRICES_B),
      { cookie },
    );
    expect(identical.statusCode).toBe(303);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 4,
      professionalBase: 400,
      clinicalBase: 500,
      rushSurcharge: 40,
      revisionFee: 45,
      formId: formC.formId,
    });
    expect(world.pricingRepository.versions.size).toBe(4);
  });

  it("rolls back an injected publication failure leaving current and history unchanged, then publishes the next version", async () => {
    const { world, login, cookie } = await loginPriceWorld();
    const { form: formA } = await getPricesForm(world, login.rawSessionToken);
    const saveA = await postPricesRaw(
      world,
      validPriceEntries(formA, PRICES_A),
      { cookie },
    );
    expect(saveA.statusCode).toBe(303);
    const before = world.pricingRepository.snapshot();

    const { form: formB } = await getPricesForm(world, login.rawSessionToken);
    world.pricingRepository.failNextCommit = "afterInsert";
    let outcome: any;
    try {
      outcome = await postPricesRaw(
        world,
        validPriceEntries(formB, PRICES_B),
        { cookie },
      );
    } catch (error) {
      outcome = error;
    }
    if (outcome && typeof outcome.statusCode === "number") {
      expect(outcome.statusCode).not.toBe(303);
      if (outcome.statusCode < 500) {
        expect(outcome.body).toMatch(/[\u0600-\u06FF]/);
      }
    }

    expect(world.pricingRepository.snapshot()).toEqual(before);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 2,
      professionalBase: 200,
      clinicalBase: 300,
      rushSurcharge: 20,
      revisionFee: 25,
    });

    const { form: formC } = await getPricesForm(world, login.rawSessionToken);
    const retry = await postPricesRaw(
      world,
      validPriceEntries(formC, PRICES_B),
      { cookie },
    );
    expect(retry.statusCode).toBe(303);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 3,
      professionalBase: 400,
      clinicalBase: 500,
      rushSurcharge: 40,
      revisionFee: 45,
      formId: formC.formId,
    });
  });

  it("fails closed on GET and POST when the current price pointer is missing", async () => {
    const { world, login, cookie } = await loginPriceWorld();
    world.pricingRepository.setCurrent(null);

    const page = await getWithSession(
      world.app,
      "/manager/prices",
      login.rawSessionToken,
    );
    expect(page.statusCode).not.toBe(404);
    expect(page.statusCode).toBeLessThan(500);
    expect(page.body).toContain("PRICING_UNAVAILABLE");
    expect(page.body).toContain("قیمت‌ها در دسترس نیستند.");
    expect(page.body).not.toContain(`value="${persianDigits(800)}"`);
    expect(page.body).not.toContain(`value="${persianDigits(1000)}"`);
    expect(page.body).not.toContain(`value="${persianDigits(150)}"`);
    expect(page.body).not.toContain(`value="${persianDigits(100)}"`);

    const submission = await postPricesRaw(
      world,
      [
        ["form_id", uuid(951)],
        ["csrf_token", login.csrfToken],
        ["professional_base", "200"],
        ["clinical_base", "300"],
        ["rush_surcharge", "20"],
        ["revision_fee", "25"],
      ],
      { cookie },
    );
    expect(submission.statusCode).not.toBe(303);
    expect(submission.statusCode).toBeLessThan(500);
    expect(submission.body).toContain("PRICING_UNAVAILABLE");
    expect(submission.body).toContain("قیمت‌ها در دسترس نیستند.");
    expect(world.pricingRepository.currentVersion).toBeNull();
    expect(world.pricingRepository.versions.size).toBe(1);
  });

  it("accepts inclusive dashboard limits 10–500 and rejects base 18, surcharge 2 or fee 501 independently", async () => {
    const { world, login, cookie } = await loginPriceWorld();
    const { form: acceptedForm } = await getPricesForm(
      world,
      login.rawSessionToken,
    );

    const accepted = await postPricesRaw(
      world,
      validPriceEntries(acceptedForm, {
        professional_base: "20",
        clinical_base: "1000",
        rush_surcharge: "0",
        revision_fee: "500",
      }),
      { cookie },
    );
    expect(accepted.statusCode).toBe(303);
    expect(await world.pricing.getCurrent()).toMatchObject({
      version: 2,
      professionalBase: 20,
      clinicalBase: 1000,
      rushSurcharge: 0,
      revisionFee: 500,
    });

    const invalidCases: Array<[PriceAmountField, Record<PriceAmountField, string>]> = [
      [
        "professional_base",
        {
          professional_base: "18",
          clinical_base: "1000",
          rush_surcharge: "0",
          revision_fee: "500",
        },
      ],
      [
        "rush_surcharge",
        {
          professional_base: "20",
          clinical_base: "1000",
          rush_surcharge: "2",
          revision_fee: "500",
        },
      ],
      [
        "revision_fee",
        {
          professional_base: "20",
          clinical_base: "1000",
          rush_surcharge: "0",
          revision_fee: "501",
        },
      ],
    ];

    for (const [field, prices] of invalidCases) {
      const { form } = await getPricesForm(world, login.rawSessionToken);
      const response = await postPricesRaw(
        world,
        validPriceEntries(form, prices),
        { cookie },
      );
      expect(response.statusCode).toBeLessThan(500);
      expect(response.statusCode).not.toBe(303);
      expect(response.body).toMatch(/[\u0600-\u06FF]/);
      expect(fieldErrorTexts(response.body, field).length).toBeGreaterThan(0);
      expect(await world.pricing.getCurrent()).toMatchObject({
        version: 2,
        professionalBase: 20,
        clinicalBase: 1000,
        rushSurcharge: 0,
        revisionFee: 500,
      });
      expect(world.pricingRepository.versions.size).toBe(2);
    }
  });
});

function expectNoExtraCommit(world: { pricingRepository: { events: string[] } }) {
  expect(
    world.pricingRepository.events.filter((event) =>
      event.startsWith("commitPublication:4"),
    ),
  ).toEqual([]);
}