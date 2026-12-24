import { describe, expect, it } from "vitest";
import {
  acceptOrderViaDashboard,
  allDisabledSwitches,
  bindCustomer,
  completeDraft,
  invoiceEnsureJobsFor,
  invoicesForOrder,
  latestRushOffer,
  loginSpec09Ticket06World,
  persianDigits,
  publishPricesViaDashboard,
  restartOperations,
  resumeOrderAction,
  runDueJobs,
  sendCallbackSafely,
  sendPreCheckout,
  sendSuccessfulPayment,
  uuid,
} from "./spec-09-ticket-07-harness";

describe("spec-09-ticket-07 zero surcharge and frozen invoice retry", () => {
  it.each([
    { label: "عادی", rush: false, days: 7, id: 7401 },
    { label: "عجله دارم", rush: true, days: 3, id: 7402 },
  ])(
    "at zero surcharge explicit $label freezes equal invoices but a $days-day Deadline from acceptance",
    async ({ label, rush, days, id }) => {
      const { world, login, cookie } = await loginSpec09Ticket06World();
      bindCustomer(world);
      await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
        amounts: { rush_surcharge: "0" },
      });
      const draft = completeDraft({ id: uuid(id) });
      world.ordersRepository.seed(draft);

      const started = await resumeOrderAction(world, draft.id);
      expect(started.thrown).toBeNull();
      expect(started.text).toMatch(/عادی:\s*۸۰۰ ستاره/);
      expect(started.text).toMatch(/عجله دارم:\s*۸۰۰ ستاره/);
      const offer = latestRushOffer(started.messages);
      const choice = rush ? offer.yes.data : offer.no.data;

      const chosen = await sendCallbackSafely(world, choice);
      expect(chosen.thrown).toBeNull();
      expect(chosen.text).toMatch(/مبلغ کل:\s*۸۰۰ ستاره/);
      expect(chosen.text).toMatch(/پیش‌پرداخت:\s*۴۰۰ ستاره/);
      expect(chosen.text).toMatch(/تسویه نهایی:\s*۴۰۰ ستاره/);
      await expect(world.orders.get(draft.id)).resolves.toMatchObject({
        rush,
        quoteVersion: 2,
        totalStars: 800,
        depositStars: 400,
        finalPaymentStars: 400,
      });
      const depositInvoices = invoicesForOrder(world, draft.id, "deposit");
      expect(depositInvoices).toHaveLength(1);
      expect(depositInvoices[0]).toMatchObject({ amountStars: 400 });
      const invoice = depositInvoices[0];

      await sendPreCheckout(world, {
        preCheckoutQueryId: "pc-" + id,
        invoicePayload: invoice.payload,
        totalAmount: 400,
      });
      expect(world.gateway.preCheckoutAnswers.at(-1)).toEqual({
        preCheckoutQueryId: "pc-" + id,
        ok: true,
      });
      await sendSuccessfulPayment(world, {
        invoicePayload: invoice.payload,
        totalAmount: 400,
        chargeId: "tg-" + id,
        providerChargeId: "prov-" + id,
      });
      await expect(world.orders.get(draft.id)).resolves.toMatchObject({
        state: "awaiting_acceptance",
        rush,
        depositStars: 400,
        finalPaymentStars: 400,
      });

      const acceptedResponse = await acceptOrderViaDashboard(
        world,
        login,
        draft.id,
      );
      expect(acceptedResponse.statusCode).toBe(303);
      const accepted = await world.orders.get(draft.id);
      const acceptedAt = world.clock.now();
      expect(accepted).toMatchObject({
        state: "in_progress",
        rush,
        acceptedAt,
        deadlineAt: new Date(
          acceptedAt.getTime() + days * 24 * 60 * 60 * 1000,
        ),
      });
    },
  );

  it.each([
    { label: "عادی", rush: false, total: 800, half: 400, id: 7411 },
    { label: "عجله دارم", rush: true, total: 950, half: 475, id: 7412 },
  ])(
    "after publication, pause, and a missing pointer, resumes the $label split and retries the invoice at the original amount",
    async ({ rush, total, half, id }) => {
      const { world, login, cookie } = await loginSpec09Ticket06World();
      bindCustomer(world);
      const draft = completeDraft({ id: uuid(id) });
      world.ordersRepository.seed(draft);

      const started = await resumeOrderAction(world, draft.id);
      expect(started.thrown).toBeNull();
      const offer = latestRushOffer(started.messages);
      world.gateway.failNextInvoiceLink();
      const choice = rush ? offer.yes.data : offer.no.data;
      const bound = await sendCallbackSafely(world, choice);
      void bound;

      await expect(world.orders.get(draft.id)).resolves.toMatchObject({
        rush,
        quoteVersion: 1,
        totalStars: total,
        depositStars: half,
        finalPaymentStars: half,
      });
      expect(invoicesForOrder(world, draft.id)).toEqual([]);
      expect(invoiceEnsureJobsFor(world, draft.id)).toHaveLength(1);

      await publishPricesViaDashboard(world, login.rawSessionToken, cookie, {
        amounts: { phd_base: "900", rush_surcharge: "200" },
        enabled: allDisabledSwitches(),
      });
      world.pricingRepository.setCurrent(null);
      restartOperations(world);

      const detail = await resumeOrderAction(world, draft.id);
      expect(detail.thrown).toBeNull();
      expect(detail.text).toMatch(
        new RegExp("مبلغ کل:\\s*" + persianDigits(total) + " ستاره"),
      );
      expect(detail.text).toMatch(
        new RegExp("پیش‌پرداخت:\\s*" + persianDigits(half) + " ستاره"),
      );
      expect(detail.text).toMatch(
        new RegExp("تسویه نهایی:\\s*" + persianDigits(half) + " ستاره"),
      );
      expect(detail.text).not.toContain(persianDigits(900));
      expect(detail.text).not.toContain(persianDigits(1100));

      await runDueJobs(world);
      const invoices = invoicesForOrder(world, draft.id, "deposit");
      expect(invoices).toHaveLength(1);
      expect(invoices[0]).toMatchObject({ amountStars: half });
      expect(world.gateway.invoiceLinks.at(-1)?.prices).toEqual([
        { label: "پیش‌پرداخت نگارش پروپوزال", amount: half },
      ]);
      await expect(world.orders.get(draft.id)).resolves.toMatchObject({
        rush,
        quoteVersion: 1,
        totalStars: total,
        depositStars: half,
        finalPaymentStars: half,
      });
    },
  );
});
