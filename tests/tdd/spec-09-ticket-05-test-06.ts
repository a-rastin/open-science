import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  MAJOR_PROMPT,
  TITLE_PROMPT,
  advanceToDegreePrompt,
  bindCustomer,
  combinedText,
  findButtonData,
  loginSpec09Ticket05World,
  messagesSince,
  sendCallback,
  sendText,
} from "./spec-09-ticket-05-harness";

describe("spec-09-ticket-05 Major validation and trimming", () => {
  it("trims Major independently from University and accepts 1 and 200 Unicode code points including supplementary characters", async () => {
    const validCases = [
      { input: "  ف  ", expected: "ف" },
      {
        input: "  " + "😀".repeat(199) + "د" + "  ",
        expected: "😀".repeat(199) + "د",
      },
    ];

    for (const testCase of validCases) {
      const { world } = await loginSpec09Ticket05World();
      bindCustomer(world);
      const degreeMessages = await advanceToDegreePrompt(world, {
        university: "  دانشگاه تهران  ",
      });
      await sendCallback(
        world,
        findButtonData(degreeMessages, "دکتری حرفه‌ای"),
      );

      const mark = world.gateway.messages.length;
      await sendText(world, testCase.input);
      const reply = messagesSince(world, mark);

      const [draft] = await world.orders.listForCustomer(CUSTOMER_PHONE);
      expect(draft).toMatchObject({
        university: "دانشگاه تهران",
        degree: "professional_doctorate",
        major: testCase.expected,
      });
      expect(combinedText(reply)).toContain(TITLE_PROMPT);
      expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe(
        "title",
      );
    }
  });

  it("rejects blank and 201-code-point Major including supplementary characters without changing prior answers", async () => {
    const { world } = await loginSpec09Ticket05World();
    bindCustomer(world);
    const degreeMessages = await advanceToDegreePrompt(world, {
      university: "دانشگاه علوم پزشکی تهران",
    });
    await sendCallback(
      world,
      findButtonData(degreeMessages, "دکتری حرفه‌ای"),
    );
    const draft = await world.orders.findActiveForCustomer(CUSTOMER_PHONE);
    expect(draft).toBeTruthy();

    for (const input of ["   ", "😀".repeat(201)]) {
      const mark = world.gateway.messages.length;
      await sendText(world, input);
      const reply = combinedText(messagesSince(world, mark));

      expect(await world.orders.get(draft!.id)).toMatchObject({
        university: "دانشگاه علوم پزشکی تهران",
        degree: "professional_doctorate",
        major: null,
      });
      expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe(
        "major",
      );
      expect(reply).toContain(MAJOR_PROMPT);
      expect(reply).not.toContain(TITLE_PROMPT);
    }
  });
});
