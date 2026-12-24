import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  DEGREE_PROMPT,
  MAJOR_PROMPT,
  SPEC_09_DEGREES,
  advanceToDegreePrompt,
  bindCustomer,
  combinedText,
  degreeButtonLabels,
  findButtonData,
  loginSpec09Ticket05World,
  messagesSince,
  sendCallback,
} from "./spec-09-ticket-05-harness";

describe("spec-09-ticket-05 enabled Degree selection", () => {
  it("shows the five enabled Degrees in display order after University and persists each stored value", async () => {
    for (const entry of SPEC_09_DEGREES) {
      const { world } = await loginSpec09Ticket05World();
      bindCustomer(world);

      const degreeMessages = await advanceToDegreePrompt(world, {
        university: "دانشگاه تهران",
      });
      expect(combinedText(degreeMessages)).toContain(DEGREE_PROMPT);
      expect(degreeButtonLabels(degreeMessages)).toEqual(
        SPEC_09_DEGREES.map((item) => item.label),
      );

      const data = findButtonData(degreeMessages, entry.label);
      const mark = world.gateway.messages.length;
      await sendCallback(world, data);
      const replyMessages = messagesSince(world, mark);

      const [draft] = await world.orders.listForCustomer(CUSTOMER_PHONE);
      expect(draft).toMatchObject({
        degree: entry.degree,
        university: "دانشگاه تهران",
      });
      expect(combinedText(replyMessages)).toContain(MAJOR_PROMPT);
      expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe(
        "major",
      );
    }
  });
});
