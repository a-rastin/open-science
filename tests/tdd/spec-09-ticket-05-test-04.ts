import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  DEGREE_PROMPT,
  MAJOR_PROMPT,
  STUDENT_NAME_PROMPT,
  TITLE_PROMPT,
  bindCustomer,
  combinedText,
  loginSpec09Ticket05World,
  majorButtons,
  makeDraft,
  messagesSince,
  reachMajorPrompt,
  restartOperations,
  resumeDraftFromShop,
  sendCallback,
  sendText,
  suspendAllDegrees,
  uuid,
} from "./spec-09-ticket-05-harness";

describe("spec-09-ticket-05 free-text Major intake", () => {
  it("retires Major keyboards, ignores obsolete Major callbacks without advancing, and accepts nonmedical text", async () => {
    const { world } = await loginSpec09Ticket05World();
    bindCustomer(world);
    const { majorMessages } = await reachMajorPrompt(world);

    expect(combinedText(majorMessages)).toContain(MAJOR_PROMPT);
    expect(majorButtons(majorMessages)).toEqual([]);
    for (const label of [
      "پزشکی",
      "دندان پزشکی",
      "داروسازی",
      "بیماری‌های داخلی",
      "جراحی عمومی",
    ]) {
      expect(
        majorButtons(majorMessages).some((button) => button.text === label),
      ).toBe(false);
    }

    const draft = await world.orders.findActiveForCustomer(CUSTOMER_PHONE);
    expect(draft).toMatchObject({
      university: "دانشگاه تهران",
      degree: "professional_doctorate",
      major: null,
    });

    let mark = world.gateway.messages.length;
    let thrown: unknown = null;
    try {
      await sendCallback(world, "major:medicine");
    } catch (error) {
      thrown = error;
    }
    const obsoleteReply = combinedText(messagesSince(world, mark));
    expect(obsoleteReply).not.toContain(TITLE_PROMPT);
    expect(await world.orders.get(draft!.id)).toMatchObject({ major: null });
    expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe(
      "major",
    );

    mark = world.gateway.messages.length;
    await sendText(world, "  مهندسی هوافضا  ");
    const textReply = combinedText(messagesSince(world, mark));

    expect(await world.orders.get(draft!.id)).toMatchObject({
      university: "دانشگاه تهران",
      degree: "professional_doctorate",
      major: "مهندسی هوافضا",
    });
    expect(textReply).toContain(TITLE_PROMPT);
    expect(textReply).not.toContain(STUDENT_NAME_PROMPT);
    expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe("title");

    await sendCallback(world, "major:dentistry");
    expect(await world.orders.get(draft!.id)).toMatchObject({
      major: "مهندسی هوافضا",
    });
    expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe("title");
  });

  it("asks for a free-text Major for a Degree paused after saving, even during a full pause", async () => {
    const { world, login, cookie } = await loginSpec09Ticket05World();
    bindCustomer(world);
    const draft = makeDraft({
      id: uuid(4501),
      customerPhone: CUSTOMER_PHONE,
      university: "دانشگاه علوم پزشکی تهران",
      degree: "professional_doctorate",
    });
    world.ordersRepository.seed(draft);

    await suspendAllDegrees(world, login.rawSessionToken, cookie);
    restartOperations(world);

    const { allMessages } = await resumeDraftFromShop(world);
    const surface = combinedText(allMessages);
    expect(surface).toContain(MAJOR_PROMPT);
    expect(surface).not.toContain(DEGREE_PROMPT);
    expect(majorButtons(allMessages)).toEqual([]);

    const mark = world.gateway.messages.length;
    await sendText(world, "پرستاری");
    const reply = combinedText(messagesSince(world, mark));

    expect(reply).toContain(TITLE_PROMPT);
    expect(await world.orders.get(draft.id)).toMatchObject({
      state: "draft",
      university: "دانشگاه علوم پزشکی تهران",
      degree: "professional_doctorate",
      major: "پرستاری",
    });
    expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe("title");
  });
});
