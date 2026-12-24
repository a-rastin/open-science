import { describe, expect, it } from "vitest";
import {
  DEGREE_PREFIXES,
  FRESH_VERSION_ONE,
  MANAGER_CHAT_ID,
  PRICE_NOW,
  extractEditorValues,
  followRedirect,
  getPricesForm,
  getWithSession,
  historyRowFor,
  loginSpec09Ticket03World,
  loseNextPricesResponseAfterCommit,
  makeExpandedVersion,
  parseHistoryCursors,
  parseHistoryRows,
  persianDigits,
  postPricesRaw,
  stripTags,
  uuid,
  validTicket02Entries,
} from "./spec-09-ticket-03-harness";

describe("spec-09-ticket-03 fresh saves, saved/current versions, and uncertain responses", () => {
  it("publishes a fresh UUID's whole list even unchanged or from an older tab and separates saved from current after another publication intervenes", async () => {
    const { world, login, cookie } = await loginSpec09Ticket03World();
    const { form: oldTab } = await getPricesForm(world, login.rawSessionToken);
    const { form: pauseForm } = await getPricesForm(
      world,
      login.rawSessionToken,
    );

    const disabled = Object.fromEntries(
      DEGREE_PREFIXES.map((prefix) => [prefix, "0"]),
    );
    const savePause = await postPricesRaw(
      world,
      validTicket02Entries(pauseForm, {
        amounts: { phd_base: "900" },
        enabled: disabled,
      }),
      { cookie },
    );
    expect(savePause.statusCode).toBe(303);
    expect(savePause.headers.location).toContain("saved=2");

    const { form: unchangedForm } = await getPricesForm(
      world,
      login.rawSessionToken,
    );
    const saveUnchanged = await postPricesRaw(
      world,
      validTicket02Entries(unchangedForm),
      { cookie },
    );
    expect(saveUnchanged.statusCode).toBe(303);
    expect(saveUnchanged.headers.location).toContain("saved=3");
    expect(world.pricingRepository.versions.get(3)).toMatchObject({
      version: 3,
      phdBase: 900,
      subspecialtyEnabled: false,
      clinicalEnabled: false,
      professionalEnabled: false,
      phdEnabled: false,
      mastersEnabled: false,
      formId: unchangedForm.formId,
    });

    const saveOldTab = await postPricesRaw(
      world,
      validTicket02Entries(oldTab),
      { cookie },
    );
    expect(saveOldTab.statusCode).toBe(303);
    expect(saveOldTab.headers.location).toContain("saved=4");
    expect(world.pricingRepository.versions.get(4)).toMatchObject({
      version: 4,
      subspecialtyBase: 1000,
      clinicalBase: 900,
      professionalBase: 800,
      phdBase: 800,
      mastersBase: 700,
      subspecialtyEnabled: true,
      clinicalEnabled: true,
      professionalEnabled: true,
      phdEnabled: true,
      mastersEnabled: true,
      rushSurcharge: 150,
      revisionFee: 100,
      formId: oldTab.formId,
    });
    expect(
      parseHistoryRows(
        (await getWithSession(world.app, "/manager/prices", login.rawSessionToken))
          .body ?? "",
      ).map((row) => row.version),
    ).toEqual([4, 3, 2, 1]);

    const { form: formD } = await getPricesForm(world, login.rawSessionToken);
    const saveD = await postPricesRaw(
      world,
      validTicket02Entries(formD, { amounts: { phd_base: "920" } }),
      { cookie },
    );
    expect(saveD.statusCode).toBe(303);
    expect(saveD.headers.location).toContain("saved=5");

    const { form: formE } = await getPricesForm(world, login.rawSessionToken);
    const saveE = await postPricesRaw(
      world,
      validTicket02Entries(formE, { amounts: { phd_base: "940" } }),
      { cookie },
    );
    expect(saveE.statusCode).toBe(303);
    expect(saveE.headers.location).toContain("saved=6");

    const followed = await followRedirect(
      world.app,
      saveD,
      login.rawSessionToken,
    );
    expect(followed.statusCode).toBe(200);
    const text = stripTags(followed.body ?? "");
    expect(text).toMatch(/نسخهٔ ثبت‌شده: ۵/);
    expect(text).toMatch(/نسخهٔ جاری: ۶/);

    const followedForm = extractEditorValues(followed.body ?? "");
    expect(followedForm.amounts.phd_base).toBe(persianDigits(940));
    const rows = parseHistoryRows(followed.body ?? "");
    expect(rows.map((row) => row.version)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(historyRowFor(rows, 5).text).toContain(persianDigits(920));
    expect(historyRowFor(rows, 6).text).toContain(persianDigits(940));
    expect(world.pricingRepository.currentVersion).toBe(6);
  });

  it("reloads current values and paged history after an uncertain response without silently publishing under a new UUID", async () => {
    const rows = [
      FRESH_VERSION_ONE,
      ...Array.from({ length: 11 }, (_, index) => {
        const version = index + 2;
        return makeExpandedVersion(version, {
          phdBase: 800 + version * 2,
          publishedAt: new Date(PRICE_NOW.getTime() + version * 60_000),
          managerChatId: MANAGER_CHAT_ID,
          formId: uuid(900 + version),
        });
      }),
    ];
    const { world, login, cookie } = await loginSpec09Ticket03World({
      rows,
      currentVersion: 12,
    });
    const versionTwelve = world.pricingRepository.snapshot().versions.get(12);

    const firstPage = await getPricesForm(world, login.rawSessionToken);
    expect(parseHistoryRows(firstPage.page.body ?? "").map((row) => row.version)).toEqual([
      12, 11, 10, 9, 8, 7, 6, 5, 4, 3,
    ]);
    const firstCursors = parseHistoryCursors(firstPage.page.body ?? "");
    const secondPageCursor = firstCursors.find((cursor) => cursor.before === 3);
    expect(secondPageCursor).toBeTruthy();
    const initialSecondPage = await getWithSession(
      world.app,
      secondPageCursor!.url,
      login.rawSessionToken,
    );
    expect(parseHistoryRows(initialSecondPage.body ?? "").map((row) => row.version)).toEqual([
      2, 1,
    ]);

    const submittedEntries = validTicket02Entries(firstPage.form, {
      amounts: { phd_base: "910", revision_fee: "111" },
    });
    const submittedFormId = firstPage.form.formId;
    loseNextPricesResponseAfterCommit(world);
    await expect(
      postPricesRaw(world, submittedEntries, { cookie }),
    ).rejects.toThrow(/simulated lost dashboard response after commit/);

    const afterLost = world.pricingRepository.snapshot();
    expect(afterLost.versions.size).toBe(13);
    expect(afterLost.currentVersion).toBe(13);
    expect(afterLost.versions.get(13)).toMatchObject({
      version: 13,
      phdBase: 910,
      revisionFee: 111,
      formId: submittedFormId,
      managerChatId: MANAGER_CHAT_ID,
    });
    expect(afterLost.versions.get(12)).toEqual(versionTwelve);

    const reloaded = await getWithSession(
      world.app,
      "/manager/prices",
      login.rawSessionToken,
    );
    expect(reloaded.statusCode).toBe(200);
    expect(world.pricingRepository.versions.size).toBe(13);
    const reloadedText = stripTags(reloaded.body ?? "");
    expect(reloadedText).toContain("نسخهٔ جاری: ۱۳");
    const reloadedRows = parseHistoryRows(reloaded.body ?? "");
    expect(reloadedRows.map((row) => row.version)).toEqual([
      13, 12, 11, 10, 9, 8, 7, 6, 5, 4,
    ]);
    const reloadedForm = extractEditorValues(reloaded.body ?? "");
    expect(reloadedForm.csrfToken).toBe(login.csrfToken);
    expect(reloadedForm.formId).not.toBe(submittedFormId);
    expect(reloadedForm.amounts.phd_base).toBe(persianDigits(910));
    expect(reloadedForm.amounts.revision_fee).toBe(persianDigits(111));

    const reloadedCursor = parseHistoryCursors(reloaded.body ?? "").find(
      (cursor) => cursor.before === 4,
    );
    expect(reloadedCursor).toBeTruthy();
    const olderPage = await getWithSession(
      world.app,
      reloadedCursor!.url,
      login.rawSessionToken,
    );
    expect(olderPage.statusCode).toBe(200);
    expect(parseHistoryRows(olderPage.body ?? "").map((row) => row.version)).toEqual([
      3, 2, 1,
    ]);
    const olderForm = extractEditorValues(olderPage.body ?? "");
    expect(olderForm.amounts.phd_base).toBe(persianDigits(910));
    expect(olderForm.formId).not.toBe(reloadedForm.formId);

    const replay = await postPricesRaw(world, submittedEntries, { cookie });
    expect(replay.statusCode).toBe(303);
    expect(replay.headers.location).toContain("saved=13");
    expect(world.pricingRepository.versions.size).toBe(13);
    expect(world.pricingRepository.currentVersion).toBe(13);

    const deliberate = await postPricesRaw(
      world,
      validTicket02Entries(reloadedForm, {
        amounts: { phd_base: "930", revision_fee: "111" },
      }),
      { cookie },
    );
    expect(deliberate.statusCode).toBe(303);
    expect(deliberate.headers.location).toContain("saved=14");
    expect(world.pricingRepository.versions.size).toBe(14);
    expect(world.pricingRepository.versions.get(14)).toMatchObject({
      version: 14,
      phdBase: 930,
      revisionFee: 111,
      formId: reloadedForm.formId,
    });
  });
});
