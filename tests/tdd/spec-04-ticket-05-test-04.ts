import { afterEach, describe, expect, it } from "vitest";
import {
  FILE_RETRIEVAL_LABEL,
  NOW,
  READY_TIME,
  bindOrderCustomer,
  cleanupCreatedTempDirs,
  createWorld,
  deliveryJobsFor,
  findMyOrdersAction,
  makeStateOrder,
  messagesSince,
  removeDeliverable,
  replaceOrderState,
  seedDeliverable,
  sendCustomerCallback,
  stateSnapshot,
  textOf,
} from "./spec-04-ticket-05-harness";

afterEach(cleanupCreatedTempDirs);

function expectPersianExplanation(messages: any[]): string {
  expect(messages.length).toBeGreaterThan(0);
  const text = textOf(messages);
  expect(text).toMatch(/[\u0600-\u06FF]/);
  return text;
}

async function resendSetup(id: string, customerPhone: string) {
  const order = makeStateOrder("delivered", { id, customerPhone });
  const world = createWorld({ initialNow: NOW, orders: [order] });
  bindOrderCustomer(world, order);
  const version = await seedDeliverable(world, order.id, 1, {
    deliveredAt: READY_TIME,
    telegramFileId: "stored-refusal-file",
  });
  const actionData = await findMyOrdersAction(
    world,
    order.id,
    FILE_RETRIEVAL_LABEL,
  );
  return { world, order, version, actionData };
}

function expectNoSideEffects(
  world: any,
  orderId: string,
  before: any,
  referenceAttemptsBefore: number,
  documentsBefore: any[],
) {
  expect(stateSnapshot(world)).toEqual(before);
  expect(world.gateway.referenceSendAttempts).toHaveLength(
    referenceAttemptsBefore,
  );
  expect(world.gateway.documents).toEqual(documentsBefore);
  expect(deliveryJobsFor(world, orderId, 1)).toHaveLength(0);
}

describe("spec-04-ticket-05 دریافت فایل‌ها refusal and stale paths", () => {
  it("refuses an Awaiting Final Payment Order with PAYMENT_REQUIRED Persian copy and never sends its unreleased Deliverable", async () => {
    const { world, order, version, actionData } = await resendSetup(
      "files-refuse-awaiting",
      "+989120005401",
    );
    replaceOrderState(world, order, "awaiting_final_payment");
    await world.deliverablesRepository.update({
      ...version,
      deliveredAt: null,
    });
    const before = stateSnapshot(world);
    const referenceAttemptsBefore = world.gateway.referenceSendAttempts.length;
    const documentsBefore = structuredClone(world.gateway.documents);
    const mark = world.gateway.messages.length;

    await sendCustomerCallback(world, actionData);

    const text = expectPersianExplanation(messagesSince(world, mark));
    expect(text).toMatch(/پرداخت|تسویه/);
    expectNoSideEffects(
      world,
      order.id,
      before,
      referenceAttemptsBefore,
      documentsBefore,
    );
  });

  const missingReleaseCases = [
    {
      name: "no Deliverable version",
      mutate: async (world: any, version: any) => {
        removeDeliverable(world, version.id);
      },
    },
    {
      name: "only an unreleased Deliverable version",
      mutate: async (world: any, version: any) => {
        await world.deliverablesRepository.update({
          ...version,
          deliveredAt: null,
        });
      },
    },
  ];

  for (const testCase of missingReleaseCases) {
    it(`refuses a Delivered Order with ${testCase.name} with a Persian explanation and no side effects`, async () => {
      const { world, order, version, actionData } = await resendSetup(
        `files-refuse-${testCase.name.replace(/\s+/g, "-")}`,
        "+989120005402",
      );
      await testCase.mutate(world, version);
      const before = stateSnapshot(world);
      const referenceAttemptsBefore = world.gateway.referenceSendAttempts.length;
      const documentsBefore = structuredClone(world.gateway.documents);
      const mark = world.gateway.messages.length;

      await sendCustomerCallback(world, actionData);

      expectPersianExplanation(messagesSince(world, mark));
      expectNoSideEffects(
        world,
        order.id,
        before,
        referenceAttemptsBefore,
        documentsBefore,
      );
    });
  }

  const staleStates = [
    "draft",
    "awaiting_acceptance",
    "in_progress",
    "in_revision",
    "cancelled",
  ] as const;

  for (const state of staleStates) {
    it(`explains a stale دریافت فایل‌ها action in ${state} with no state or job changes`, async () => {
      const { world, order, actionData } = await resendSetup(
        `files-stale-${state}`,
        "+989120005403",
      );
      replaceOrderState(world, order, state);
      const before = stateSnapshot(world);
      const referenceAttemptsBefore = world.gateway.referenceSendAttempts.length;
      const documentsBefore = structuredClone(world.gateway.documents);
      const mark = world.gateway.messages.length;

      await sendCustomerCallback(world, actionData);

      const text = expectPersianExplanation(messagesSince(world, mark));
      expect(text.trim().length).toBeGreaterThan(0);
      expectNoSideEffects(
        world,
        order.id,
        before,
        referenceAttemptsBefore,
        documentsBefore,
      );
    });
  }
});
