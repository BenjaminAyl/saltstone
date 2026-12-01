import { expect, test } from "@playwright/test";

import {
  activePage, banner, center, dragMouse, endTurn, idle, join, openLobby, playOneByClick, startMatch,
} from "./helpers";

test("two players trade turns, play cards and never see each other's hand", async ({ browser }) => {
  test.setTimeout(180_000);
  const [a, b] = await startMatch(browser, "e2e");

  let minionsSeen = false;
  for (let turn = 0; turn < 8; turn++) {
    const active = await activePage(a, b);
    const other = active === a ? b : a;
    for (let i = 0; i < 4 && (await playOneByClick(active)); i++);
    if ((await active.locator('[data-testid="my-board"] [data-entity]').count()) > 0) minionsSeen = true;
    await endTurn(active);
    await expect(banner(other)).toContainText("Your turn");
  }
  expect(minionsSeen).toBe(true);
  // the opponent's hand is never rendered: only a count
  await expect(a.getByTestId("hand").locator("[data-card]")).not.toHaveCount(0);
  await expect(a.getByTestId("hero-opponent")).toContainText(/hand \d+/);
});

test("a bad deck code explains what is wrong", async ({ page }) => {
  await openLobby(page);
  await page.getByTestId("room-input").fill(`bad-${Date.now()}`);
  await page.getByTestId("deck-code").check();
  await page.getByTestId("deck-code-input").fill("not-a-deck");
  await page.getByTestId("join").click();
  await expect(page.getByTestId("lobby-error")).toContainText(/deck/i);
});

test("drag a card from hand to the board, then attack with the targeting arrow", async ({ browser }) => {
  test.setTimeout(180_000);
  const [a, b] = await startMatch(browser, "drag");

  let dragged = false;
  let attacked = false;
  for (let turn = 0; turn < 24 && !(dragged && attacked); turn++) {
    const active = await activePage(a, b);
    await idle(active);

    // 1) attack with the arrow, if something on my board is ready
    const ready = active.locator('[data-testid="my-board"] .ring-emerald-400').first();
    if (!attacked && (await ready.count())) {
      const from = await center(ready);
      const lifted = { x: from.x, y: from.y - 120 };
      await dragMouse(active, from, lifted, false);
      await expect(active.getByTestId("targeting-arrow")).toBeVisible();
      const target = active.locator(".ring-red-500").first();
      await expect(target).toBeVisible();
      await dragMouse(active, lifted, await center(target));
      await expect(active.getByTestId("floater").first()).toBeVisible();
      await expect(active.getByTestId("targeting-arrow")).toHaveCount(0);
      attacked = true;
    }

    // 2) try dragging the first playable card onto the board (a targeted card enters arrow mode instead)
    const playable = active.locator('[data-testid="hand"] .ring-emerald-400');
    await idle(active);
    if (!dragged && (await playable.count())) {
      const hand = active.locator('[data-testid="hand"] [data-card]');
      const before = await hand.count();
      await dragMouse(active, await center(playable.first()), { x: 640, y: 380 });
      await active.waitForTimeout(400);
      await idle(active);
      if ((await hand.count()) < before) dragged = true;
      else await active.keyboard.press("Escape");
    }

    // 3) click-play the rest so minions reach the board for later attacks
    for (let i = 0; i < 4 && (await playOneByClick(active)); i++);
    await endTurn(active);
  }
  expect(dragged, "a card was played by dragging it onto the board").toBe(true);
  expect(attacked, "an attack was made with the targeting arrow").toBe(true);
});

test("the lobby offers every Classic deck and two of them start a game", async ({ browser }) => {
  const room = `decks-${Date.now()}`;
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await openLobby(a);
  const options = a.getByTestId("starter-select").locator("option");
  await expect(options).toHaveCount(12); // 11 decks + "Random deck"
  await join(a, room, "zoo", "Alice");
  await join(b, room, "freeze_mage", "Bob");
  await expect(a.getByTestId("confirm-mulligan")).toBeVisible();
  await expect(b.getByTestId("confirm-mulligan")).toBeVisible();
});
