import { describe, expect, it } from "vitest";
import {
  CHAT,
  CUSTOMER_PHONE,
  USER_ID,
  buttonLabels,
  combinedSurface,
  combinedTextSince,
  createRuntime,
  createWorld,
  findButtonData,
  findButtonDataContaining,
  findDetailAndAction,
  messagesSince,
  sendCallback,
  sendText,
} from "./spec-02-ticket-04-harness";

describe("spec-02-ticket-04 Draft resume after restart", () => {
  it("resumes an unfinished Draft at its first missing intake field after a restart without repeating completed answers", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    let runtime = createRuntime(world);
    await sendText(world, runtime, "فروشگاه");
    await sendCallback(world, runtime, "decl:accept");
    await sendText(world, runtime, "دانشگاه علوم پزشکی تهران");
    const draft = (await runtime.orders.listForCustomer(CUSTOMER_PHONE))[0];

    runtime = createRuntime(world);

    const resumeData = await findDetailAndAction(
      world,
      runtime,
      draft.id,
      "ادامهٔ سفارش",
    );
    const resumeMark = world.gateway.messages.length;
    await sendCallback(world, runtime, resumeData);
    const resumeMessages = messagesSince(world, resumeMark);
    const resumeSurface = combinedSurface(resumeMessages);

    expect(resumeSurface).toContain("لطفا مقطع تحصیلی خود را انتخاب کنید.");
    expect(resumeSurface).not.toContain("نام دانشگاه محل تحصیل خود را بنویسید.");
    findButtonData(resumeMessages, "دکتری حرفه‌ای");
    findButtonData(resumeMessages, "دکتری تخصصی بالینی");
    expect(await runtime.orders.get(draft.id)).toMatchObject({
      state: "draft",
      university: "دانشگاه علوم پزشکی تهران",
      degree: null,
    });
    const conversation = await world.conversations.get(CHAT);
    expect(conversation?.draftOrderId).toBe(draft.id);
    expect(conversation?.university).toBeUndefined();
    expect(conversation?.title).toBeUndefined();

    const degreeData = findButtonData(resumeMessages, "دکتری حرفه‌ای");
    const majorMark = world.gateway.messages.length;
    await sendCallback(world, runtime, degreeData);
    const majorMessages = messagesSince(world, majorMark);
    findButtonData(majorMessages, "پزشکی");
    findButtonData(majorMessages, "دندان پزشکی");
    findButtonData(majorMessages, "داروسازی");
    expect(await runtime.orders.get(draft.id)).toMatchObject({
      university: "دانشگاه علوم پزشکی تهران",
      degree: "professional_doctorate",
    });

    const medicineData = findButtonData(majorMessages, "پزشکی");
    const titleMark = world.gateway.messages.length;
    await sendCallback(world, runtime, medicineData);
    const titleSurface = combinedTextSince(world, titleMark);
    expect(titleSurface).toContain("عنوان پروپوزال خود را بنویسید.");
    expect(await runtime.orders.get(draft.id)).toMatchObject({
      university: "دانشگاه علوم پزشکی تهران",
      degree: "professional_doctorate",
      major: "medicine",
      title: null,
    });
  });

  it("resumes at the first field missing on the Order even when the persisted conversation step is stale", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    let runtime = createRuntime(world);
    const draft = await runtime.orders.createDraft(CUSTOMER_PHONE);
    await runtime.orders.updateDraft(draft.id, {
      university: "دانشگاه تهران",
      degree: "clinical_specialty_doctorate",
      major: "general_surgery",
    });
    await world.conversations.save({
      chatId: CHAT,
      step: "major",
      draftOrderId: draft.id,
    });

    runtime = createRuntime(world);

    const resumeData = await findDetailAndAction(
      world,
      runtime,
      draft.id,
      "ادامهٔ سفارش",
    );
    const mark = world.gateway.messages.length;
    await sendCallback(world, runtime, resumeData);
    const resumeMessages = messagesSince(world, mark);
    const surface = combinedSurface(resumeMessages);

    expect(surface).toContain("عنوان پروپوزال خود را بنویسید.");
    expect(surface).not.toContain("نام دانشگاه محل تحصیل خود را بنویسید.");
    expect(surface).not.toContain("لطفا مقطع تحصیلی خود را انتخاب کنید.");
    expect(buttonLabels(resumeMessages)).not.toContain("جراحی عمومی");
    expect(await runtime.orders.get(draft.id)).toMatchObject({
      university: "دانشگاه تهران",
      degree: "clinical_specialty_doctorate",
      major: "general_surgery",
      title: null,
    });
  });
});

describe("spec-02-ticket-04 menu availability during intake", () => {
  it("keeps سفارش‌های من available during intake without storing it as an intake answer", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    await sendText(world, runtime, "فروشگاه");
    await sendCallback(world, runtime, "decl:accept");
    const draft = (await runtime.orders.listForCustomer(CUSTOMER_PHONE))[0];
    const mark = world.gateway.messages.length;

    await sendText(world, runtime, "سفارش‌های من");

    const surface = combinedSurface(messagesSince(world, mark));
    expect(surface).toContain("پیش‌نویس");
    expect(await runtime.orders.get(draft.id)).toMatchObject({
      state: "draft",
      university: null,
      title: null,
    });
    expect(await runtime.orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(1);
    const conversation = await world.conversations.get(CHAT);
    expect(conversation?.draftOrderId).toBe(draft.id);
  });

  it("shows the main menu on /start without deleting the Draft or its intake progress", async () => {
    const world = createWorld();
    world.customers.bind(CHAT, CUSTOMER_PHONE, USER_ID);
    const runtime = createRuntime(world);
    await sendText(world, runtime, "فروشگاه");
    await sendCallback(world, runtime, "decl:accept");
    await sendText(world, runtime, "دانشگاه علوم پزشکی تهران");
    const draft = (await runtime.orders.listForCustomer(CUSTOMER_PHONE))[0];
    const mark = world.gateway.messages.length;

    await sendText(world, runtime, "/start");

    const menuSurface = combinedSurface(messagesSince(world, mark));
    for (const label of ["فروشگاه", "سفارش‌های من", "پشتیبانی", "اطلاعات کاربری"]) {
      expect(menuSurface).toContain(label);
    }
    expect(await runtime.orders.get(draft.id)).toMatchObject({
      id: draft.id,
      state: "draft",
      university: "دانشگاه علوم پزشکی تهران",
    });
    expect(await runtime.orders.listForCustomer(CUSTOMER_PHONE)).toHaveLength(1);
    expect(await runtime.orders.findActiveForCustomer(CUSTOMER_PHONE)).toMatchObject({
      id: draft.id,
    });
    const conversation = await world.conversations.get(CHAT);
    expect(conversation?.draftOrderId).toBe(draft.id);
  });
});
