import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  SPEC_09_DEGREES,
  advanceToDegreePrompt,
  armOrderLock,
  bindCustomer,
  combinedText,
  degreeButtonLabels,
  findButtonData,
  loginSpec09Ticket05World,
  messagesSince,
  publishPricesViaDashboard,
  sendCallback,
  suspendAllDegrees,
} from "./spec-09-ticket-05-harness";

describe("spec-09-ticket-05 Degree selection locking", () => {
  it("locks the acting conversation so a pause committed while waiting wins", async () => {
    const { world, login, cookie } = await loginSpec09Ticket05World({
      concurrentTransactions: true,
    });
    bindCustomer(world);
    const degreeMessages = await advanceToDegreePrompt(world);
    const data = findButtonData(degreeMessages, "دکتری حرفه‌ای");

    world.conversations.onLock = async (chatId) => {
      if (chatId !== CUSTOMER_CHAT) return;
      await suspendAllDegrees(world, login.rawSessionToken, cookie);
    };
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
    expect(surface).toMatch(/توقف|غیرفعال|هیچ|موقت|فعال نیست/);
    expect(degreeButtonLabels(replyMessages)).toEqual([]);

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

  it("locks the owned Draft so a concurrent cancellation prevents writing the Degree", async () => {
    const { world } = await loginSpec09Ticket05World({
      concurrentTransactions: true,
    });
    bindCustomer(world);
    const degreeMessages = await advanceToDegreePrompt(world);
    const data = findButtonData(degreeMessages, "دکتری حرفه‌ای");
    const draft = await world.orders.findActiveForCustomer(CUSTOMER_PHONE);
    expect(draft).toBeTruthy();

    armOrderLock(world, async () => {
      await world.orders.cancel(draft!.id, "manager");
    });
    let thrown: unknown = null;
    try {
      await sendCallback(world, data);
    } catch (error) {
      thrown = error;
    }

    expect(await world.orders.get(draft!.id)).toMatchObject({
      id: draft!.id,
      state: "cancelled",
      degree: null,
      university: "دانشگاه تهران",
    });
  });

  it("share-locks the pricing pointer so a publication committed at that boundary is seen", async () => {
    const { world, login, cookie } = await loginSpec09Ticket05World({
      concurrentTransactions: true,
    });
    bindCustomer(world);
    const degreeMessages = await advanceToDegreePrompt(world);
    const data = findButtonData(degreeMessages, "دکتری تخصصی بالینی");

    world.pricingRepository.onLockCurrentForShare = async () => {
      await publishPricesViaDashboard(
        world,
        login.rawSessionToken,
        cookie,
        { enabled: { clinical: "0" } },
      );
    };
    const mark = world.gateway.messages.length;
    let thrown: unknown = null;
    try {
      await sendCallback(world, data);
    } catch (error) {
      thrown = error;
    }
    const replyMessages = messagesSince(world, mark);

    if (thrown) expect(thrown).toMatchObject({ code: "DEGREE_DISABLED" });
    expect(combinedText(replyMessages)).toMatch(/[\u0600-\u06FF]/);
    expect(degreeButtonLabels(replyMessages)).toEqual(
      SPEC_09_DEGREES.filter((entry) => entry.prefix !== "clinical").map(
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
});
