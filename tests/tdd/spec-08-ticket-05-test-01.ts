import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  OFFER_ID_PATTERN,
  beginPendingOffer,
  bindCustomerToOrder,
  buttonData,
  createTicket05World,
  invoiceEnsureJobs,
  invoicesFor,
  latestOfferPrompt,
  makeTicket05Draft,
  runDueJobs,
  sendCallback,
  uuid,
} from "./spec-08-ticket-05-harness";

describe("spec-08-ticket-05 Customer Rush choice", () => {
  it("commits a pending offer and the Persian totals prompt after Title without freezing the Draft", async () => {
    const order = makeTicket05Draft({
      id: uuid(5101),
      customerPhone: "+989120005101",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);

    const { conversation, prompt } = await beginPendingOffer(world, order);

    expect(conversation).toMatchObject({
      step: "rush",
      draftOrderId: order.id,
      offerVersion: 1,
    });
    expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    expect(prompt.text ?? "").toContain("۸۰۰");
    expect(prompt.text ?? "").toContain("۹۵۰");
    expect(buttonData(prompt, "عادی")).toBe(
      `rush:${conversation?.offerId}:no`,
    );
    expect(buttonData(prompt, "عجله دارم")).toBe(
      `rush:${conversation?.offerId}:yes`,
    );

    const draft = await world.orders.get(order.id);
    expect(draft).toMatchObject({
      state: "draft",
      rush: null,
      quoteVersion: null,
      totalStars: null,
      depositStars: null,
      finalPaymentStars: null,
    });
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(0);
    expect(invoicesFor(world, order.id)).toHaveLength(0);
  });

  it("freezes the standard choice, clears the offer, shows the split and queues one Deposit obligation", async () => {
    const order = makeTicket05Draft({
      id: uuid(5102),
      customerPhone: "+989120005102",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);

    const { conversation } = await beginPendingOffer(world, order);
    expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    const prompt = latestOfferPrompt(world);
    const mark = world.gateway.messages.length;

    await sendCallback(world, buttonData(prompt, "عادی"));

    const frozen = await world.orders.get(order.id);
    expect(frozen).toMatchObject({
      state: "draft",
      rush: false,
      quoteVersion: 1,
      totalStars: 800,
      depositStars: 400,
      finalPaymentStars: 400,
    });
    const after = await world.conversations.get(CUSTOMER_CHAT);
    expect(after?.offerId ?? null).toBeNull();
    expect(after?.offerVersion ?? null).toBeNull();
    const reply = world.gateway.messages
      .slice(mark)
      .map((message: any) => message.text ?? "")
      .join("\n");
    expect(reply).toContain("۴۰۰");

    const jobs = invoiceEnsureJobs(world, order.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "invoice.ensure",
      dedupeKey: "invoice:deposit:" + order.id + ":ensure",
      maxAttempts: 8,
      backoffMs: 5_000,
    });
    await runDueJobs(world);
    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      purpose: "deposit",
      amountStars: 400,
    });
  });

  it("freezes the Rush choice with the surcharge and equal halves", async () => {
    const order = makeTicket05Draft({
      id: uuid(5103),
      customerPhone: "+989120005103",
    });
    const world = createTicket05World({ orders: [order] });
    bindCustomerToOrder(world, order);

    const { conversation } = await beginPendingOffer(world, order);
    expect(conversation?.offerId ?? null).toEqual(expect.stringMatching(OFFER_ID_PATTERN));
    const prompt = latestOfferPrompt(world);

    await sendCallback(world, buttonData(prompt, "عجله دارم"));

    const frozen = await world.orders.get(order.id);
    expect(frozen).toMatchObject({
      state: "draft",
      rush: true,
      quoteVersion: 1,
      totalStars: 950,
      depositStars: 475,
      finalPaymentStars: 475,
    });
    const after = await world.conversations.get(CUSTOMER_CHAT);
    expect(after?.offerId ?? null).toBeNull();
    expect(after?.offerVersion ?? null).toBeNull();
    expect(invoiceEnsureJobs(world, order.id)).toHaveLength(1);
    await runDueJobs(world);
    const invoices = invoicesFor(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      purpose: "deposit",
      amountStars: 475,
    });
  });
});
