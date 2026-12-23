import { afterEach, describe, expect, it } from "vitest";
import {
  FINAL_PAYMENT_LABEL,
  NOW,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  findUrlButtons,
  invoicesForOrder,
  makeInvoice,
  makeStateOrder,
  readyNoticeMessages,
  uploadOrderDeliverable,
} from "./spec-04-ticket-02-harness";

afterEach(cleanupCreatedTempDirs);

const DEGREE_CASES = [
  {
    degree: "professional_doctorate",
    major: "medicine",
    totalStars: 800,
    half: 400,
    phone: "+989120001001",
    chatId: "customer-chat-prof",
  },
  {
    degree: "clinical_specialty_doctorate",
    major: "internal_medicine",
    totalStars: 1000,
    half: 500,
    phone: "+989120001002",
    chatId: "customer-chat-clin",
  },
] as const;

describe("spec-04-ticket-02 Final Payment invoice on first upload", () => {
  for (const testCase of DEGREE_CASES) {
    it(`creates one Final Payment invoice of the frozen half in XTR with a unique payload for ${testCase.degree}`, async () => {
      const order = makeStateOrder("in_progress", {
        id: `first-upload-${testCase.degree}`,
        customerPhone: testCase.phone,
        degree: testCase.degree,
        major: testCase.major,
        totalStars: testCase.totalStars,
        depositStars: testCase.half,
        finalPaymentStars: testCase.half,
      });
      const world = createWorld({ initialNow: NOW, orders: [order] });
      bindOrderCustomer(world, order, testCase.chatId);

      await uploadOrderDeliverable(world, order.id);

      expect(world.gateway.invoiceLinks).toHaveLength(1);
      const linkCall = world.gateway.invoiceLinks[0];
      expect(linkCall.currency).toBe("XTR");
      expect(Array.isArray(linkCall.prices)).toBe(true);
      expect(linkCall.prices.length).toBeGreaterThan(0);
      const totalAmount = linkCall.prices.reduce(
        (sum: number, price: any) => sum + price.amount,
        0,
      );
      expect(totalAmount).toBe(testCase.half);
      for (const price of linkCall.prices) {
        expect(Number.isInteger(price.amount)).toBe(true);
      }

      const invoices = invoicesForOrder(world, order.id);
      expect(invoices).toHaveLength(1);
      const invoice = invoices[0];
      expect(invoice).toMatchObject({
        id: expect.any(String),
        orderId: order.id,
        revisionRequestId: null,
        purpose: "final_payment",
        amountStars: testCase.half,
        payload: `os:invoice:${invoice.id}`,
        telegramInvoiceLink: expect.any(String),
        createdAt: NOW,
      });
      expect(linkCall.payload).toBe(invoice.payload);
      expect(invoice.telegramInvoiceLink.length).toBeGreaterThan(0);
      expect(
        await world.payments.getInvoiceForTarget({
          orderId: order.id,
          purpose: "final_payment",
        }),
      ).toEqual(invoice);
      expect(await world.payments.findInvoiceByPayload(invoice.payload)).toEqual(invoice);
    });
  }

  it("reuses an existing Final Payment invoice for the Order without calling createInvoiceLink again", async () => {
    const order = makeStateOrder("in_progress", {
      id: "first-upload-existing-final",
      customerPhone: "+989120001003",
    });
    const existing = makeInvoice(order.id, {
      id: "existing-final",
      amountStars: order.finalPaymentStars,
      payload: "os:invoice:existing-final",
      telegramInvoiceLink: "https://t.me/$existing-final",
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [existing],
    });
    bindOrderCustomer(world, order, "customer-chat-existing");

    await uploadOrderDeliverable(world, order.id);

    expect(world.gateway.invoiceLinks).toHaveLength(0);
    const invoices = invoicesForOrder(world, order.id);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toEqual(existing);
    const notices = readyNoticeMessages(world);
    expect(notices).toHaveLength(1);
    const urlButtons = findUrlButtons(notices, FINAL_PAYMENT_LABEL);
    expect(urlButtons).toHaveLength(1);
    expect(urlButtons[0].url).toBe(existing.telegramInvoiceLink);
  });

  it("keeps a Deposit invoice for the same Order separate from the Final Payment invoice", async () => {
    const order = makeStateOrder("in_progress", {
      id: "first-upload-two-purposes",
      customerPhone: "+989120001004",
    });
    const deposit = makeInvoice(order.id, {
      id: "existing-deposit",
      purpose: "deposit",
      amountStars: order.depositStars,
      payload: "os:invoice:existing-deposit",
      telegramInvoiceLink: "https://t.me/$existing-deposit",
    });
    const world = createWorld({
      initialNow: NOW,
      orders: [order],
      invoices: [deposit],
    });
    bindOrderCustomer(world, order, "customer-chat-purposes");

    await uploadOrderDeliverable(world, order.id);

    expect(world.gateway.invoiceLinks).toHaveLength(1);
    const invoices = invoicesForOrder(world, order.id);
    expect(invoices).toHaveLength(2);
    expect(invoices).toContainEqual(deposit);
    const finalInvoice = invoices.find(
      (invoice: any) => invoice.purpose === "final_payment",
    );
    expect(finalInvoice).toMatchObject({
      orderId: order.id,
      purpose: "final_payment",
      amountStars: order.finalPaymentStars,
      revisionRequestId: null,
      payload: `os:invoice:${finalInvoice.id}`,
    });
  });
});
