import { describe, expect, it } from "vitest";
import {
  CUSTOMER_PHONE,
  TITLE_PROMPT,
  advanceToDegreePrompt,
  bindCustomer,
  combinedText,
  findButtonData,
  findButtonDataContaining,
  getWithSession,
  loginSpec09Ticket05World,
  messagesSince,
  restartOperations,
  sendCallback,
  sendText,
} from "./spec-09-ticket-05-harness";

describe("spec-09-ticket-05 persisted intake and escaped Order details", () => {
  it("keeps valid trimmed University and Major across restart and escapes them in Customer and Manager Order details", async () => {
    const { world, login } = await loginSpec09Ticket05World();
    bindCustomer(world);
    const rawUniversity = "  <b>دانشگاه</b> & علوم پزشکی  ";
    const rawMajor = "  <script>alert(1)</script> & مهندسی  ";
    const storedUniversity = "<b>دانشگاه</b> & علوم پزشکی";
    const storedMajor = "<script>alert(1)</script> & مهندسی";

    const degreeMessages = await advanceToDegreePrompt(world, {
      university: rawUniversity,
    });
    await sendCallback(
      world,
      findButtonData(degreeMessages, "دکتری حرفه‌ای"),
    );
    const majorMark = world.gateway.messages.length;
    await sendText(world, rawMajor);
    expect(combinedText(messagesSince(world, majorMark))).toContain(
      TITLE_PROMPT,
    );

    restartOperations(world);
    const [order] = await world.orders.listForCustomer(CUSTOMER_PHONE);
    expect(order).toMatchObject({
      customerPhone: CUSTOMER_PHONE,
      university: storedUniversity,
      degree: "professional_doctorate",
      major: storedMajor,
      state: "draft",
    });

    let mark = world.gateway.messages.length;
    await sendText(world, "سفارش‌های من");
    const listMessages = messagesSince(world, mark);
    const viewData = findButtonDataContaining(listMessages, order.id);
    mark = world.gateway.messages.length;
    await sendCallback(world, viewData);
    const customerDetail = combinedText(messagesSince(world, mark));

    expect(customerDetail).not.toContain("<script>");
    expect(customerDetail).not.toContain("<b>دانشگاه</b>");
    expect(customerDetail).toContain(
      "&lt;b&gt;دانشگاه&lt;/b&gt; &amp; علوم پزشکی",
    );
    expect(customerDetail).toContain(
      "&lt;script&gt;alert(1)&lt;/script&gt; &amp; مهندسی",
    );

    const detail = await getWithSession(
      world.app,
      `/manager/orders/${encodeURIComponent(order.id)}`,
      login.rawSessionToken,
    );
    expect(detail.statusCode).toBe(200);
    const body = detail.body ?? "";
    expect(body).not.toContain("<script>alert(1)</script>");
    expect(body).not.toContain("<b>دانشگاه</b>");
    expect(body).toContain("&lt;b&gt;دانشگاه&lt;/b&gt; &amp; علوم پزشکی");
    expect(body).toContain(
      "&lt;script&gt;alert(1)&lt;/script&gt; &amp; مهندسی",
    );
  });
});
