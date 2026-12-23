import { describe, it } from "vitest";
import {
  CUSTOMER_USER,
  OTHER_CHAT,
  OTHER_CUSTOMER_PHONE,
  OTHER_USER,
  UNBOUND_CHAT,
  createRevisionFeeCheckoutWorld,
  rejectPreCheckout,
} from "./spec-05-ticket-03-harness";

const MISSING_INVOICE_PATTERN = /صورت|یافت نشد/;
const MISSING_REQUEST_PATTERN = /بازنگری|درخواست|یافت نشد/;
const OWNER_PATTERN = /تعلق|حساب|مشتری|مالک/;

describe("spec-05-ticket-03 Revision Fee pre-checkout payload and owner rejections", () => {
  it("rejects an unknown invoice payload with a Persian reason and no state changes", async () => {
    const { world } = await createRevisionFeeCheckoutWorld(
      "revision-fee-unknown-payload",
    );
    await rejectPreCheckout(
      world,
      {
        invoicePayload: "os:invoice:does-not-exist",
        totalAmount: 100,
        preCheckoutQueryId: "pcq-revision-fee-unknown-payload",
      },
      MISSING_INVOICE_PATTERN,
    );
  });

  it("rejects malformed and empty invoice payloads as missing invoices", async () => {
    const { world } = await createRevisionFeeCheckoutWorld(
      "revision-fee-malformed-payload",
    );
    await rejectPreCheckout(
      world,
      {
        invoicePayload: "not-an-invoice-payload",
        totalAmount: 100,
        preCheckoutQueryId: "pcq-revision-fee-malformed-payload",
      },
      MISSING_INVOICE_PATTERN,
    );
    await rejectPreCheckout(
      world,
      {
        invoicePayload: "",
        totalAmount: 100,
        preCheckoutQueryId: "pcq-revision-fee-empty-payload",
      },
      MISSING_INVOICE_PATTERN,
    );
  });

  it("rejects a revision_fee invoice whose Revision Request does not exist", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-missing-request",
      { invoiceOverrides: { revisionRequestId: "revision-does-not-exist" } },
    );
    await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        preCheckoutQueryId: "pcq-revision-fee-missing-request",
      },
      MISSING_REQUEST_PATTERN,
    );
  });

  it("rejects a Telegram user with no Customer binding", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-unbound-user",
    );
    await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        userId: "unknown-telegram-user",
        preCheckoutQueryId: "pcq-revision-fee-unbound-user",
      },
      OWNER_PATTERN,
    );
  });

  it("rejects a Telegram user bound to a different Customer", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-other-owner",
    );
    world.customers.bind(OTHER_CHAT, OTHER_USER, OTHER_CUSTOMER_PHONE);
    await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        chatId: OTHER_CHAT,
        userId: OTHER_USER,
        preCheckoutQueryId: "pcq-revision-fee-other-owner",
      },
      OWNER_PATTERN,
    );
  });

  it("rejects the Customer's Telegram user when the querying chat is bound to a different Customer", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-wrong-query-chat",
    );
    world.customers.bind(OTHER_CHAT, OTHER_USER, OTHER_CUSTOMER_PHONE);
    await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        chatId: OTHER_CHAT,
        userId: CUSTOMER_USER,
        preCheckoutQueryId: "pcq-revision-fee-wrong-query-chat",
      },
      OWNER_PATTERN,
    );
  });

  it("rejects a Telegram user bound to a different Customer in the Customer's chat", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-wrong-query-user",
    );
    world.customers.bind(OTHER_CHAT, OTHER_USER, OTHER_CUSTOMER_PHONE);
    await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        userId: OTHER_USER,
        preCheckoutQueryId: "pcq-revision-fee-wrong-query-user",
      },
      OWNER_PATTERN,
    );
  });

  it("rejects a querying chat with no Customer binding", async () => {
    const { world, invoice } = await createRevisionFeeCheckoutWorld(
      "revision-fee-unbound-query-chat",
    );
    await rejectPreCheckout(
      world,
      {
        invoicePayload: invoice.payload,
        totalAmount: 100,
        chatId: UNBOUND_CHAT,
        userId: CUSTOMER_USER,
        preCheckoutQueryId: "pcq-revision-fee-unbound-query-chat",
      },
      OWNER_PATTERN,
    );
  });
});
