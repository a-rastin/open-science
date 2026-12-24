import { describe, expect, it } from "vitest";
import {
  DEFAULT_INVOICE_LIMITS,
  FAKE_INVOICE_LIMITS,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  FakePricingRepository,
  VERSION_ONE,
  createPricingFor,
  createClock,
  managerFor,
  uuid,
} from "./spec-08-ticket-02-harness";

const PRICES_A = {
  professionalBase: 200,
  clinicalBase: 300,
  rushSurcharge: 20,
  revisionFee: 25,
};
const PRICES_B = {
  professionalBase: 400,
  clinicalBase: 500,
  rushSurcharge: 40,
  revisionFee: 45,
};
const PRICES_C = {
  professionalBase: 240,
  clinicalBase: 300,
  rushSurcharge: 20,
  revisionFee: 25,
};

describe("spec-08-ticket-02 Pricing publication replay, conflicts, and atomic versions", () => {
  it("locks the pointer FOR UPDATE before replay lookup and appends the next complete version with UTC instant and actor", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository, {
      clock: createClock(PRICE_NOW),
      invoiceLimits: FAKE_INVOICE_LIMITS,
    });
    const formId = uuid(201);

    const published = await pricing.publish(managerFor(), formId, PRICES_A);

    expect(published).toEqual({
      version: 2,
      ...PRICES_A,
      publishedAt: PRICE_NOW,
      managerChatId: MANAGER_CHAT_ID,
      formId,
    });
    expect(published.publishedAt).toBeInstanceOf(Date);
    expect(published.publishedAt.toISOString()).toBe(PRICE_NOW.toISOString());
    expect(await pricing.getCurrent()).toEqual(published);
    expect(await pricing.getVersion(1)).toEqual(VERSION_ONE);
    expect(await pricing.getVersion(2)).toEqual(published);
    expect(repository.currentVersion).toBe(2);
    expect(repository.versions.size).toBe(2);

    expect(repository.events[0]).toBe("lockCurrentForUpdate");
    expect(repository.events[1]).toBe(`findByFormId:${formId}`);
    expect(repository.events[2]).toBe("commitPublication:2");
    expect(
      repository.events.filter((event) => event.startsWith("commitPublication")),
    ).toHaveLength(1);
  });

  it("allocates the next version from the locked pointer rather than a timestamp", async () => {
    const repository = new FakePricingRepository(false);
    repository.seedVersion({
      ...VERSION_ONE,
      version: 5,
      managerChatId: MANAGER_CHAT_ID,
      formId: uuid(299),
    });
    repository.setCurrent(5);
    const pricing = createPricingFor(repository, {
      clock: createClock(new Date("2030-01-01T00:00:00.000Z")),
      invoiceLimits: DEFAULT_INVOICE_LIMITS,
    });

    const published = await pricing.publish(managerFor(), uuid(202), PRICES_A);
    expect(published.version).toBe(6);
    expect(repository.currentVersion).toBe(6);
    expect(await pricing.getVersion(5)).toMatchObject({ version: 5 });
  });

  it("returns the original version for the same actor and normalized values on a known form ID without moving the pointer", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository, {
      clock: createClock(PRICE_NOW),
      invoiceLimits: FAKE_INVOICE_LIMITS,
    });
    const formIdA = uuid(203);
    const formIdB = uuid(204);
    const first = await pricing.publish(managerFor(), formIdA, PRICES_A);
    const second = await pricing.publish(managerFor(), formIdB, PRICES_B);
    expect(first.version).toBe(2);
    expect(second.version).toBe(3);

    repository.events = [];
    const replay = await pricing.publish(managerFor(), formIdA, PRICES_A);

    expect(replay).toEqual(first);
    expect(await pricing.getCurrent()).toMatchObject({
      version: 3,
      ...PRICES_B,
      formId: formIdB,
    });
    expect(repository.currentVersion).toBe(3);
    expect(repository.versions.size).toBe(3);
    expect(repository.events[0]).toBe("lockCurrentForUpdate");
    expect(repository.events[1]).toBe(`findByFormId:${formIdA}`);
    expect(
      repository.events.some((event) => event.startsWith("commitPublication")),
    ).toBe(false);
  });

  it("rejects conflicting values or actor reuse of a known form ID without changing current or history", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository, {
      clock: createClock(PRICE_NOW),
      invoiceLimits: FAKE_INVOICE_LIMITS,
    });
    const formIdA = uuid(205);
    const formIdB = uuid(206);
    await pricing.publish(managerFor(), formIdA, PRICES_A);
    await pricing.publish(managerFor(), formIdB, PRICES_B);
    const before = repository.snapshot();

    await expect(
      pricing.publish(managerFor(), formIdA, PRICES_C),
    ).rejects.toBeInstanceOf(Error);
    expect(repository.snapshot()).toEqual(before);

    await expect(
      pricing.publish(managerFor("900999"), formIdA, PRICES_A),
    ).rejects.toBeInstanceOf(Error);
    expect(repository.snapshot()).toEqual(before);

    expect(await pricing.getCurrent()).toMatchObject({
      version: 3,
      ...PRICES_B,
    });
  });

  it("publishes identical values once more under a fresh UUID and rolls back failed commits", async () => {
    const repository = new FakePricingRepository();
    const pricing = createPricingFor(repository, {
      clock: createClock(PRICE_NOW),
      invoiceLimits: FAKE_INVOICE_LIMITS,
    });
    const formIdA = uuid(207);
    await pricing.publish(managerFor(), formIdA, PRICES_A);

    const identical = await pricing.publish(managerFor(), uuid(208), PRICES_A);
    expect(identical.version).toBe(3);
    expect(identical).toMatchObject({ ...PRICES_A, formId: uuid(208) });
    expect(repository.versions.size).toBe(3);
    expect(repository.currentVersion).toBe(3);

    const before = repository.snapshot();
    repository.failNextCommit = "afterInsert";
    await expect(
      pricing.publish(managerFor(), uuid(209), PRICES_B),
    ).rejects.toThrow(/simulated/);
    expect(repository.snapshot()).toEqual(before);
    expect(await pricing.getCurrent()).toMatchObject({
      version: 3,
      ...PRICES_A,
    });

    repository.failNextCommit = "before";
    await expect(
      pricing.publish(managerFor(), uuid(210), PRICES_B),
    ).rejects.toThrow(/simulated/);
    expect(repository.snapshot()).toEqual(before);
    expect(repository.versions.size).toBe(3);
  });

  it("fails closed with PRICING_UNAVAILABLE when the current pointer is missing instead of substituting initial rates", async () => {
    const repository = new FakePricingRepository();
    repository.setCurrent(null);
    const pricing = createPricingFor(repository, {
      clock: createClock(PRICE_NOW),
      invoiceLimits: FAKE_INVOICE_LIMITS,
    });

    await expect(pricing.editor()).rejects.toMatchObject({
      code: "PRICING_UNAVAILABLE",
      message: "قیمت‌ها در دسترس نیستند.",
    });
    await expect(
      pricing.publish(managerFor(), uuid(211), PRICES_A),
    ).rejects.toMatchObject({
      code: "PRICING_UNAVAILABLE",
      message: "قیمت‌ها در دسترس نیستند.",
    });

    expect(repository.currentVersion).toBeNull();
    expect(repository.versions.size).toBe(1);
    expect(repository.events.filter((event) => event.includes("commit"))).toEqual(
      [],
    );
  });
});