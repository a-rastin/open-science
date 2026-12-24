import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_PHONE,
  DEGREE_PROMPT,
  UNIVERSITY_PROMPT,
  acceptDeclaration,
  bindCustomer,
  combinedText,
  loginSpec09Ticket05World,
  messagesSince,
  sendText,
} from "./spec-09-ticket-05-harness";

describe("spec-09-ticket-05 University validation and trimming", () => {
  it("trims University and accepts 1 and 200 Unicode code points including supplementary characters", async () => {
    const validCases = [
      { input: "  د  ", expected: "د" },
      {
        input: "  " + "😀".repeat(199) + "د" + "  ",
        expected: "😀".repeat(199) + "د",
      },
    ];

    for (const testCase of validCases) {
      const { world } = await loginSpec09Ticket05World();
      bindCustomer(world);
      const { acceptedMessages } = await acceptDeclaration(world);
      expect(combinedText(acceptedMessages)).toContain(UNIVERSITY_PROMPT);

      const mark = world.gateway.messages.length;
      await sendText(world, testCase.input);
      const reply = messagesSince(world, mark);

      const [draft] = await world.orders.listForCustomer(CUSTOMER_PHONE);
      expect(draft).toMatchObject({ university: testCase.expected });
      expect(combinedText(reply)).toContain(DEGREE_PROMPT);
      expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe(
        "degree",
      );
    }
  });

  it("rejects blank and 201-code-point University including supplementary characters while repeating the prompt", async () => {
    const { world } = await loginSpec09Ticket05World();
    bindCustomer(world);
    await acceptDeclaration(world);

    for (const input of [" \t\n ", "😀".repeat(200) + "د"]) {
      const mark = world.gateway.messages.length;
      await sendText(world, input);
      const reply = messagesSince(world, mark);

      const [draft] = await world.orders.listForCustomer(CUSTOMER_PHONE);
      expect(draft).toMatchObject({ university: null });
      expect((await world.conversations.get(CUSTOMER_CHAT))?.step).toBe(
        "university",
      );
      expect(combinedText(reply)).toContain(UNIVERSITY_PROMPT);
      expect(combinedText(reply)).not.toContain(DEGREE_PROMPT);
    }
  });
});
