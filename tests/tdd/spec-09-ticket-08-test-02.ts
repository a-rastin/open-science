import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CHAT,
  CUSTOMER_USER,
  MAJOR_PROMPT,
  TITLE_PROMPT,
  collectButtons,
  legacyMajorMenuJob,
  loginSpec09Ticket08World,
  makeDraft,
  pendingJobsForChat,
  pendingMajorPromptJobs,
  restartOperations,
  runDueJobs,
  runIntakeUpgrade,
  seedJob,
  sendCallbackSafely,
  sendTextSafely,
  uuid,
} from "./spec-09-ticket-08-harness";

describe("spec-09-ticket-08 retiring obsolete menus and resuming Major intake", () => {
  it("retires obsolete Major menu jobs, resumes unfinished Major as text, and rejects old callbacks", async () => {
    const { world } = await loginSpec09Ticket08World();
    world.customers.bind(CUSTOMER_CHAT, CUSTOMER_USER, "+989120000801");
    const draft = makeDraft({
      id: uuid(8201),
      customerPhone: "+989120000801",
      university: "دانشگاه تهران",
      degree: "phd",
      major: null,
      title: null,
    });
    world.ordersRepository.seed(draft);
    await world.conversations.save({
      chatId: CUSTOMER_CHAT,
      step: "major",
      draftOrderId: draft.id,
    });

    seedJob(world, legacyMajorMenuJob(CUSTOMER_CHAT));
    const unrelated = seedJob(world, {
      id: "unrelated-message-job",
      dedupeKey: "order:unrelated:paid",
      payload: { chatId: CUSTOMER_CHAT, text: "پیام نامرتبط" },
    });

    await runIntakeUpgrade(world);

    const obsolete = world.scheduler.jobs.find(
      (job: any) => job.id === "legacy-major-menu-job",
    );
    expect(obsolete).toMatchObject({ status: "done" });
    expect(obsolete.completedAt).toBeInstanceOf(Date);
    expect(
      world.scheduler.jobs.find((job: any) => job.id === unrelated.id),
    ).toMatchObject({ status: "pending" });

    const promptJobs = pendingMajorPromptJobs(world, CUSTOMER_CHAT);
    expect(
      promptJobs,
      "upgrade must queue one text Major prompt for an unfinished Major conversation",
    ).toHaveLength(1);
    expect(JSON.stringify(promptJobs[0].payload)).not.toContain("major:");

    await runDueJobs(world);
    const text = world.gateway.messages
      .map((message: any) => message.text ?? "")
      .join("\n");
    expect(text).toContain(MAJOR_PROMPT);
    const buttons = collectButtons(world.gateway.messages);
    expect(
      buttons.filter((button: any) =>
        String(button.callback_data ?? button.callbackData ?? "").startsWith(
          "major:",
        ),
      ),
    ).toEqual([]);

    restartOperations(world);

    const obsoleteClick = await sendCallbackSafely(world, "major:medicine");
    expect(obsoleteClick.text).not.toContain(TITLE_PROMPT);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      major: null,
      state: "draft",
    });
    await expect(world.conversations.get(CUSTOMER_CHAT)).resolves.toMatchObject({
      step: "major",
      draftOrderId: draft.id,
    });

    const answer = await sendTextSafely(world, "  پزشکی  ");
    expect(answer.text).toContain(TITLE_PROMPT);
    await expect(world.orders.get(draft.id)).resolves.toMatchObject({
      major: "پزشکی",
      state: "draft",
    });
    await expect(world.conversations.get(CUSTOMER_CHAT)).resolves.toMatchObject({
      step: "title",
      draftOrderId: draft.id,
    });
  });
});
