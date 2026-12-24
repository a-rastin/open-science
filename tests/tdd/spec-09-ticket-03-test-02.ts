import { describe, expect, it } from "vitest";
import {
  AMOUNT_FIELDS,
  DEGREE_PREFIXES,
  FRESH_VERSION_ONE,
  getPricesForm,
  loginSpec09Ticket03World,
  mixedDigits,
  postPricesRaw,
  Spec09Ticket03PricingRepository,
  validTicket02Entries,
} from "./spec-09-ticket-03-harness";

const MANAGER_ONE = "900111";
const MANAGER_TWO = "900222";

const AMOUNTS_A = {
  subspecialty_base: "1100",
  clinical_base: "940",
  professional_base: "860",
  phd_base: "920",
  masters_base: "720",
  rush_surcharge: "180",
  revision_fee: "105",
};

const ENABLED_A = {
  subspecialty: "1",
  clinical: "0",
  professional: "1",
  phd: "1",
  masters: "0",
};

const CHANGED_AMOUNTS: Record<(typeof AMOUNT_FIELDS)[number], string> = {
  subspecialty_base: "1102",
  clinical_base: "942",
  professional_base: "862",
  phd_base: "922",
  masters_base: "722",
  rush_surcharge: "182",
  revision_fee: "106",
};

function mixedAmounts(): Record<(typeof AMOUNT_FIELDS)[number], string> {
  return Object.fromEntries(
    Object.entries(AMOUNTS_A).map(([field, value]) => [
      field,
      mixedDigits(value),
    ]),
  ) as Record<(typeof AMOUNT_FIELDS)[number], string>;
}

describe("spec-09-ticket-03 normalized replay comparison and conflicts", () => {
  it("rejects a reused UUID when only one normalized amount or one switch differs, leaving history and pointer unchanged", async () => {
    const { world, login, cookie } = await loginSpec09Ticket03World();
    const { form } = await getPricesForm(world, login.rawSessionToken);
    const saveA = await postPricesRaw(
      world,
      validTicket02Entries(form, { amounts: AMOUNTS_A, enabled: ENABLED_A }),
      { cookie },
    );
    expect(saveA.statusCode).toBe(303);
    const before = world.pricingRepository.snapshot();
    expect(before.versions.size).toBe(2);

    for (const field of AMOUNT_FIELDS) {
      const response = await postPricesRaw(
        world,
        validTicket02Entries(form, {
          amounts: { ...mixedAmounts(), [field]: CHANGED_AMOUNTS[field] },
          enabled: ENABLED_A,
        }),
        { cookie },
      );
      expect(response.statusCode, `changed amount ${field}`).toBe(409);
      expect(response.body, `changed amount ${field}`).toMatch(
        /[\u0600-\u06FF]/,
      );
      expect(
        world.pricingRepository.snapshot(),
        `changed amount ${field}`,
      ).toEqual(before);
    }

    for (const prefix of DEGREE_PREFIXES) {
      const flipped = {
        ...ENABLED_A,
        [prefix]: ENABLED_A[prefix] === "1" ? "0" : "1",
      };
      const response = await postPricesRaw(
        world,
        validTicket02Entries(form, {
          amounts: mixedAmounts(),
          enabled: flipped,
        }),
        { cookie },
      );
      expect(response.statusCode, `changed switch ${prefix}`).toBe(409);
      expect(response.body, `changed switch ${prefix}`).toMatch(
        /[\u0600-\u06FF]/,
      );
      expect(
        world.pricingRepository.snapshot(),
        `changed switch ${prefix}`,
      ).toEqual(before);
    }
  });

  it("rejects another Manager reusing the same UUID and normalized values without mutation", async () => {
    const pricingRepository = new Spec09Ticket03PricingRepository();
    pricingRepository.seedVersion(FRESH_VERSION_ONE);
    pricingRepository.setCurrent(1);
    const managerOne = await loginSpec09Ticket03World({
      pricingRepository,
      env: { TELEGRAM_MANAGER_CHAT_ID: MANAGER_ONE },
    });
    const managerTwo = await loginSpec09Ticket03World({
      pricingRepository,
      env: { TELEGRAM_MANAGER_CHAT_ID: MANAGER_TWO },
    });

    const { form: formOne } = await getPricesForm(
      managerOne.world,
      managerOne.login.rawSessionToken,
    );
    const saveA = await postPricesRaw(
      managerOne.world,
      validTicket02Entries(formOne, {
        amounts: AMOUNTS_A,
        enabled: ENABLED_A,
      }),
      { cookie: managerOne.cookie },
    );
    expect(saveA.statusCode).toBe(303);
    expect(managerOne.world.pricingRepository.versions.size).toBe(2);

    const before = pricingRepository.snapshot();
    const { form: formTwo } = await getPricesForm(
      managerTwo.world,
      managerTwo.login.rawSessionToken,
    );
    const reuse = await postPricesRaw(
      managerTwo.world,
      validTicket02Entries(
        { ...formOne, csrfToken: formTwo.csrfToken },
        { amounts: mixedAmounts(), enabled: ENABLED_A },
      ),
      { cookie: managerTwo.cookie },
    );
    expect(reuse.statusCode).toBe(409);
    expect(reuse.body).toMatch(/[\u0600-\u06FF]/);
    expect(pricingRepository.snapshot()).toEqual(before);
    expect(pricingRepository.currentVersion).toBe(2);
  });
});
