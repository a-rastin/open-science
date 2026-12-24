import { describe, expect, it } from "vitest";
import {
  InMemoryConversationDatabase,
  createConversationStoreFor,
} from "./spec-08-ticket-01-harness";

const DRAFT_ID = "00000000-0000-4000-8000-000000000501";
const OFFER_ID = "00000000-0000-4000-8000-000000000502";

describe("spec-08-ticket-01 Conversation pending offer readback", () => {
  it("persists and reads back a pending offer UUID and price version against the chat and Draft", async () => {
    const db = new InMemoryConversationDatabase();
    const conversations = createConversationStoreFor(db);

    await conversations.save({
      chatId: "chat-501",
      step: "rush",
      draftOrderId: DRAFT_ID,
      offerId: OFFER_ID,
      offerVersion: 1,
    } as any);

    const readback = await conversations.get("chat-501");
    expect(readback).toMatchObject({
      step: "rush",
      draftOrderId: DRAFT_ID,
      offerId: OFFER_ID,
      offerVersion: 1,
    });
  });

  it("keeps legacy choice steps resumable with both offer fields absent", async () => {
    const db = new InMemoryConversationDatabase();
    db.seedRow("chat-502", {
      step: "rush",
      draft_order_id: DRAFT_ID,
      offer_id: null,
      offer_version: null,
    });
    const conversations = createConversationStoreFor(db);

    const readback = await conversations.get("chat-502");
    expect(readback).not.toBeNull();
    expect(readback).toMatchObject({
      step: "rush",
      draftOrderId: DRAFT_ID,
      offerId: null,
      offerVersion: null,
    });

    await conversations.save({
      chatId: "chat-503",
      step: "rush",
      draftOrderId: DRAFT_ID,
    } as any);
    expect(await conversations.get("chat-503")).toMatchObject({
      step: "rush",
      draftOrderId: DRAFT_ID,
      offerId: null,
      offerVersion: null,
    });
  });

  it("clears both offer fields together when a conversation leaves the pending choice", async () => {
    const db = new InMemoryConversationDatabase();
    const conversations = createConversationStoreFor(db);

    await conversations.save({
      chatId: "chat-504",
      step: "rush",
      draftOrderId: DRAFT_ID,
      offerId: OFFER_ID,
      offerVersion: 1,
    } as any);
    await conversations.save({
      chatId: "chat-504",
      step: null,
      draftOrderId: null,
      offerId: null,
      offerVersion: null,
    } as any);

    expect(await conversations.get("chat-504")).toMatchObject({
      step: null,
      draftOrderId: null,
      offerId: null,
      offerVersion: null,
    });
  });
});
