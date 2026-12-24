import { describe, expect, it } from "vitest";
import {
  CUSTOMER_PHONE,
  NOW,
  SHOP_PAUSED_NOTICE,
  UNIVERSITY_PROMPT,
  acceptDeclaration,
  bindCustomer,
  collectButtons,
  combinedText,
  enableAllDegrees,
  hasDeclarationAcceptance,
  loginSpec09Ticket04World,
  makeQuotedDraft,
  messagesSince,
  openShop,
  persianDigits,
  publishPricesViaDashboard,
  restartOperations,
  sendCallback,
  sendText,
  suspendAllDegrees,
  uuid,
} from "./spec-09-ticket-04-harness";

describe("spec-09-ticket-04 Draft survival and resumption through pauses", () => {
  it("resumes an unfinished Draft at the first missing answer after restart and full pause without losing University or forcing another declaration", async () => {
    const { world, login, cookie } = await loginSpec09Ticket04World();
    bindCustomer(world);
    await acceptDeclaration(world);
    const university = "دانشگاه علوم پزشکی تهران";
    await sendText(world, university);
    const draft = (await world.orders.listForCustomer(CUSTOMER_PHONE))[0];
    expect(draft).toMatchObject({
      state: "draft",
      university,
      degree: null,
    });

    await suspendAllDegrees(world, login.rawSessionToken, cookie);
    world.clock.set(new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000));
    restartOperations(world);

    const pauseShop = await openShop(world);
    expect(hasDeclarationAcceptance(pauseShop)).toBe(false);
    expect(combinedText(pauseShop)).not.toContain(UNIVERSITY_PROMPT);
    expect(await world.orders.get(draft.id)).toMatchObject({
      id: draft.id,
      state: "draft",
      university,
    });
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(1);

    await enableAllDegrees(world, login.rawSessionToken, cookie);
    restartOperations(world);

    const mark = world.gateway.messages.length;
    await sendText(world, "فروشگاه");
    const shopMessages = messagesSince(world, mark);
    expect(hasDeclarationAcceptance(shopMessages)).toBe(false);
    const resumeButton = collectButtons(shopMessages).find(
      (button) => button.text === "ادامهٔ سفارش",
    );
    if (resumeButton) {
      const resumeMark = world.gateway.messages.length;
      const callbackData =
        resumeButton.callback_data ??
        resumeButton.callbackData ??
        resumeButton.data;
      await sendCallback(world, callbackData);
      expect(combinedText(messagesSince(world, resumeMark))).toContain(
        "مقطع تحصیلی",
      );
    } else {
      expect(combinedText(shopMessages)).toContain("مقطع تحصیلی");
    }

    const afterResume = await world.orders.get(draft.id);
    expect(afterResume).toMatchObject({
      id: draft.id,
      state: "draft",
      university,
    });
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(1);
  });

  it("resumes a quoted Draft at its frozen split during a full pause after rate changes", async () => {
    const { world, login, cookie } = await loginSpec09Ticket04World();
    const quoted = makeQuotedDraft({ id: uuid(4402) });
    world.ordersRepository.seed(quoted);
    bindCustomer(world);
    await publishPricesViaDashboard(
      world,
      login.rawSessionToken,
      cookie,
      {
        amounts: {
          professional_base: "900",
          phd_base: "900",
          rush_surcharge: "200",
        },
        enabled: {
          subspecialty: "0",
          clinical: "0",
          professional: "0",
          phd: "0",
          masters: "0",
        },
      },
    );
    restartOperations(world);

    const mark = world.gateway.messages.length;
    await sendText(world, "فروشگاه");
    const shopMessages = messagesSince(world, mark);
    expect(hasDeclarationAcceptance(shopMessages)).toBe(false);
    const resumeButton = collectButtons(shopMessages).find(
      (button) => button.text === "ادامهٔ سفارش",
    );
    expect(
      Boolean(resumeButton) || combinedText(shopMessages).includes(persianDigits(950)),
    ).toBe(true);
    let messages = shopMessages;
    if (resumeButton) {
      const resumeMark = world.gateway.messages.length;
      const callbackData =
        resumeButton.callback_data ??
        resumeButton.callbackData ??
        resumeButton.data;
      await sendCallback(world, callbackData);
      messages = messagesSince(world, resumeMark);
    }

    const surface = combinedText(messages);
    expect(surface).toContain(persianDigits(950));
    expect(surface).toContain(persianDigits(475));
    expect(surface).not.toContain(SHOP_PAUSED_NOTICE);
    expect(await world.orders.get(quoted.id)).toEqual(quoted);
    expect(await world.orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(1);
  });
});
