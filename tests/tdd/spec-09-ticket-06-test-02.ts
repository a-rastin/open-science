import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  PRICING_UNAVAILABLE_TEXT,
  RUSH_PROMPT_TEXT,
  bindCustomer,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  loginSpec09Ticket06World,
  makeDraft,
  makeExpandedVersion,
  resumeOrderAction,
  rushButtons,
  uuid,
} from "./spec-09-ticket-06-harness";
import { makeLegacyVersion } from "./spec-09-ticket-01-harness";

function completePhdDraft(id) {
  return makeDraft({
    id,
    customerPhone: CUSTOMER_PHONE,
    university: "دانشگاه علوم پزشکی تهران",
    degree: "phd",
    major: "مهندسی زیست‌پزشکی",
    title: "عنوان پایان‌نامه",
    studentName: "سارا احمدی",
    supervisorNames: "دکتر رضایی",
    advisorNames: null,
    advisorAnswered: true,
  });
}

function expectNoFabricatedOfferOrObligation(world, draft, result) {
  if (result.thrown) {
    expect(result.thrown).toMatchObject({ code: "PRICING_UNAVAILABLE" });
  } else {
    expect(result.text).toContain(PRICING_UNAVAILABLE_TEXT);
  }
  expect(result.text).not.toContain(RUSH_PROMPT_TEXT);
  expect(rushButtons(result.messages)).toEqual([]);
  expect(invoicesForOrder(world, draft.id)).toEqual([]);
  expect(invoiceEnsureJobsFor(world, draft.id)).toEqual([]);
  expect(draft).toMatchObject({
    degree: "phd",
    rush: null,
    quoteVersion: null,
    totalStars: null,
    depositStars: null,
    finalPaymentStars: null,
  });
}

describe("spec-09-ticket-06 missing pricing history", () => {
  it("fails closed with PRICING_UNAVAILABLE and no offer or obligation when the pointer is missing", async () => {
    const { world } = await loginSpec09Ticket06World();
    bindCustomer(world);
    const draft = completePhdDraft(uuid(6611));
    world.ordersRepository.seed(draft);
    world.pricingRepository.setCurrent(null);

    const result = await resumeOrderAction(world, draft.id);
    expectNoFabricatedOfferOrObligation(
      world,
      await world.orders.get(draft.id),
      result,
    );
    const conversation = await world.conversations.get(CUSTOMER_CHAT);
    expect(conversation?.step ?? null).not.toBe("rush");
    expect(conversation?.offerId ?? null).toBeNull();
  });

  it("fails closed when required enabled history is absent even though the pointer and disabled row exist", async () => {
    const legacy = makeLegacyVersion(1);
    const paused = makeExpandedVersion(2, {
      phdBase: 900,
      rushSurcharge: 200,
      subspecialtyEnabled: false,
      clinicalEnabled: false,
      professionalEnabled: false,
      phdEnabled: false,
      mastersEnabled: false,
    });
    const { world } = await loginSpec09Ticket06World({
      rows: [legacy, paused],
      currentVersion: 2,
    });
    bindCustomer(world);
    const draft = completePhdDraft(uuid(6612));
    world.ordersRepository.seed(draft);

    const result = await resumeOrderAction(world, draft.id);
    expectNoFabricatedOfferOrObligation(
      world,
      await world.orders.get(draft.id),
      result,
    );
    const conversation = await world.conversations.get(CUSTOMER_CHAT);
    expect(conversation?.step ?? null).not.toBe("rush");
    expect(conversation?.offerId ?? null).toBeNull();
  });
});
