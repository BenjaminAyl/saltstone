import { expect, test } from "@playwright/test";
import { decode } from "deckstrings";

import { SERVER_DRUID_CODE as DRUID_CODE } from "../src/decks/testFixtures";
import { join, openLobby, writePack } from "./helpers";

test("build a deck from a code, save it, and join a real game with it", async ({ browser }, info) => {
  test.setTimeout(120_000);
  // A tiny pack whose dbfIds match the real pool, so the server accepts the deck.
  const dbfIds = decode(DRUID_CODE).cards.map(([dbf]) => dbf);
  const cards = dbfIds.map((dbf) => ({
    id: `T_${dbf}`, dbfId: dbf, name: `Test Card ${dbf}`, type: "MINION", cardClass: "NEUTRAL",
    rarity: "COMMON", cost: dbf % 8, attack: 1, health: 1,
  }));
  const file = await writePack(info, "builder-pack.zip", { "cards.json": JSON.stringify(cards) });

  const ctx = await browser.newContext();
  const a = await ctx.newPage();
  await a.goto("/");
  await a.getByTestId("pack-input").setInputFiles(file);
  await expect(a.getByText("No card art found")).toBeVisible(); // a partial pack still imports
  await a.getByTestId("skip-import").click();

  await a.getByTestId("open-builder").click();
  await expect(a.getByTestId("builder")).toBeVisible();
  await expect(a.getByTestId("deck-count")).toHaveText("0/30");

  // manual add / remove through the UI
  await a.getByTestId(`pool-T_${dbfIds[0]}`).click();
  await expect(a.getByTestId("deck-count")).toHaveText("1/30");
  await a.getByTestId("deck-list").locator("li").first().click();
  await expect(a.getByTestId("deck-count")).toHaveText("0/30");

  // import the server-made code: full, valid deck
  await a.getByTestId("import-code").fill(DRUID_CODE);
  await a.getByTestId("import-deck").click();
  await expect(a.getByTestId("deck-count")).toHaveText("30/30");
  await expect(a.getByTestId("problems")).toHaveCount(0);
  await a.getByTestId("deck-name").fill("My druid");
  await a.getByTestId("save-deck").click();
  await expect(a.getByTestId("saved-decks")).toContainText("My druid");

  // use it: the lobby gets the code, and the real server accepts it
  await a.getByTestId("use-deck").click();
  await expect(a.getByTestId("deck-code-input")).toHaveValue(/^AAEB/);
  const room = `builder-${Date.now()}`;
  await a.getByTestId("room-input").fill(room);
  await a.getByTestId("join").click();

  const b = await (await browser.newContext()).newPage();
  await join(b, room, "warrior", "Bob");
  await expect(a.getByTestId("confirm-mulligan")).toBeVisible();
  await expect(b.getByTestId("confirm-mulligan")).toBeVisible();

  // the saved deck survives a reload (IndexedDB)
  await a.reload();
  await expect(a.getByTestId("saved-select")).toContainText("My druid");
});

test("the builder explains it needs a pack", async ({ page }) => {
  await openLobby(page);
  await page.getByTestId("open-builder").click();
  await expect(page.getByTestId("builder-nopack")).toContainText(/asset pack/);
});
