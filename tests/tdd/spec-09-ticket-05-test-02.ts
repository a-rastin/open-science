import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  CUSTOMER_USER,
  DEGREE_PROMPT,
  OTHER_CUSTOMER_CHAT,
  OTHER_CUSTOMER_PHONE,
  OTHER_CUSTOMER_USER,
  PRICING_UNAVAILABLE_TEXT,
  SHOP_PAUSED_NOTICE,
  SPEC_09_DEGREES,
  advanceToDegreePrompt,
  bindCustomer,
  bindOtherCustomer,
  combinedText,
  degreeButtonLabels,
  enableAllDegrees,
  findButtonData,
  loginSpec09Ticket05World,
  messagesSince,
  publishPricesViaDashboard,
  resumeDraftFromShop,
  sendCallback,
  suspendAllDegrees,
} from "./spec-09-ticket-05-harness";

describe("spec-09-ticket-05 Degree selection guards", () => {
  it("rejects a now-disabled Degree with DEGREE_DISABLED, refreshes choices, and retains prior answers", async () => {
    const { world, login, cookie } = await loginSpec09Ticket05World();
    bindCustomer(world);
    const degreeMessages = await advanceToDegreePrompt(world);
    const data = findButtonData(degreeMessages, "دکتری حرفه‌ای");

    await publishPricesViaDashboard(
      world,
      login.rawSessionToken,
      cookie,
      { enabled: { professional: "0" } },
    );
    const mark = world.gateway.messages.length;
    let thrown: unknown = null;
    try {
      await sendCallback(world, data);
    } catch (error) {
      thrown = error;
    }
    const replyMessages = messagesSince(world, mark);
    const surface = combinedText(replyMessages);

    if (thrown) expect(thrown).toMatchObject({ code: "DEGREE_DISABLED" });
    expect(surface).toMatch(/[\u0600-\u06FF]/);
    expect(degreeButtonLabels(replyMessages)).toEqual(
      SPEC_09_DEGREES.filter((entry) => entry.prefix !== "professional").map(
        (entry) => entry.label,
      ),
    );

    const [draft] = await world.orders.listForCustomer(CUSTOMER_PHONE);
    expect(draft).toMatchObject({
      degree: null,
      university: "دانشگاه تهران",
    });
    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "degree",
      draftOrderId: draft.id,
    });
  });

  it("fails closed on missing pricing at Degree selection without changing prior answers", async () => {
    const { world } = await loginSpec09Ticket05World();
    bindCustomer(world);
    const degreeMessages = await advanceToDegreePrompt(world);
    const data = findButtonData(degreeMessages, "دکتری حرفه‌ای");

    world.pricingRepository.setCurrent(null);
    const mark = world.gateway.messages.length;
    let thrown: unknown = null;
    try {
      await sendCallback(world, data);
    } catch (error) {
      thrown = error;
    }
    const reply = combinedText(messagesSince(world, mark));

    if (thrown) expect(thrown).toMatchObject({ code: "PRICING_UNAVAILABLE" });
    else expect(reply).toContain(PRICING_UNAVAILABLE_TEXT);
    expect(reply).not.toContain(SHOP_PAUSED_NOTICE);

    const [draft] = await world.orders.listForCustomer(CUSTOMER_PHONE);
    expect(draft).toMatchObject({
      degree: null,
      university: "دانشگاه تهران",
    });
    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "degree",
      draftOrderId: draft.id,
    });
  });

  it("explains the pause when no choices remain, preserves answers, and resumes at Degree after reopening", async () => {
    const { world, login, cookie } = await loginSpec09Ticket05World();
    bindCustomer(world);
    const degreeMessages = await advanceToDegreePrompt(world);
    const oldData = findButtonData(degreeMessages, "دکتری حرفه‌ای");

    await suspendAllDegrees(world, login.rawSessionToken, cookie);
    const mark = world.gateway.messages.length;
    let thrown: unknown = null;
    try {
      await sendCallback(world, oldData);
    } catch (error) {
      thrown = error;
    }
    const replyMessages = messagesSince(world, mark);
    const surface = combinedText(replyMessages);

    if (thrown) expect(thrown).toMatchObject({ code: "DEGREE_DISABLED" });
    expect(surface).toMatch(/[\u0600-\u06FF]/);
    expect(surface).toMatch(/توقف|غیرفعال|هیچ|موقت|فعال نیست/);
    expect(degreeButtonLabels(replyMessages)).toEqual([]);

    let [draft] = await world.orders.listForCustomer(CUSTOMER_PHONE);
    expect(draft).toMatchObject({
      degree: null,
      university: "دانشگاه تهران",
    });
    expect(await world.conversations.get(CUSTOMER_CHAT)).toMatchObject({
      step: "degree",
      draftOrderId: draft.id,
    });

    await enableAllDegrees(world, login.rawSessionToken, cookie);
    const { allMessages } = await resumeDraftFromShop(world);
    expect(combinedText(allMessages)).toContain(DEGREE_PROMPT);
    expect(degreeButtonLabels(allMessages)).toEqual(
      SPEC_09_DEGREES.map((entry) => entry.label),
    );

    [draft] = await world.orders.listForCustomer(CUSTOMER_PHONE);
    expect(draft).toMatchObject({
      degree: null,
      university: "دانشگاه تهران",
    });
  });

  it("prevents another Customer from acquiring a saved Degree that was paused", async () => {
    const { world, login, cookie } = await loginSpec09Ticket05World();
    bindCustomer(world);
    bindOtherCustomer(world);
    const aMessages = await advanceToDegreePrompt(world);
    const bMessages = await advanceToDegreePrompt(world, {
      chatId: OTHER_CUSTOMER_CHAT,
      userId: OTHER_CUSTOMER_USER,
    });
    const aDraft = await world.orders.findActiveForCustomer(CUSTOMER_PHONE);
    const bDraft = await world.orders.findActiveForCustomer(OTHER_CUSTOMER_PHONE);
    expect(aDraft).toBeTruthy();
    expect(bDraft).toBeTruthy();

    await sendCallback(
      world,
      findButtonData(aMessages, "دکتری حرفه‌ای"),
    );
    expect(await world.orders.get(aDraft!.id)).toMatchObject({
      degree: "professional_doctorate",
    });

    await publishPricesViaDashboard(
      world,
      login.rawSessionToken,
      cookie,
      { enabled: { professional: "0" } },
    );
    const aBefore = await world.orders.get(aDraft!.id);
    const mark = world.gateway.messages.length;
    let thrown: unknown = null;
    try {
      await sendCallback(
        world,
        findButtonData(bMessages, "دکتری حرفه‌ای"),
        OTHER_CUSTOMER_CHAT,
        OTHER_CUSTOMER_USER,
      );
    } catch (error) {
      thrown = error;
    }
    const replyMessages = messagesSince(world, mark);

    if (thrown) expect(thrown).toMatchObject({ code: "DEGREE_DISABLED" });
    expect(combinedText(replyMessages)).toMatch(/[\u0600-\u06FF]/);
    expect(degreeButtonLabels(replyMessages)).toEqual(
      SPEC_09_DEGREES.filter((entry) => entry.prefix !== "professional").map(
        (entry) => entry.label,
      ),
    );
    expect(await world.orders.get(bDraft!.id)).toMatchObject({
      degree: null,
      university: "دانشگاه تهران",
    });
    expect(await world.orders.get(aDraft!.id)).toEqual(aBefore);
  });
});
