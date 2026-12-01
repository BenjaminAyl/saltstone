import { type Page, expect, test } from "@playwright/test";

async function join(page: Page, room: string, deck: "druid" | "warrior", name: string) {
  await page.goto("/");
  await page.getByTestId("skip-import").click(); // play with the text fallback
  await page.getByTestId("room-input").fill(room);
  await page.getByTestId("name-input").fill(name);
  await page.getByTestId(`deck-${deck}`).check();
  await page.getByTestId("join").click();
}

const banner = (p: Page) => p.getByTestId("turn-banner");

test("two players mulligan, play cards and trade turns with text cards", async ({ browser }) => {
  const room = `e2e-${Date.now()}`;
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await join(a, room, "druid", "Alice");
  await join(b, room, "warrior", "Bob");

  for (const p of [a, b]) {
    await expect(p.getByTestId("confirm-mulligan")).toBeVisible();
    await p.getByTestId("confirm-mulligan").click();
  }
  await expect(banner(a)).toContainText(/Your turn|Opponent's turn/);
  await expect(banner(b)).toContainText(/Your turn|Opponent's turn/);

  let minionsSeen = false;
  for (let turn = 0; turn < 8; turn++) {
    const active = (await banner(a).textContent())!.includes("Your turn") ? a : b;
    const other = active === a ? b : a;
    // play whatever is highlighted playable (cards without targets resolve immediately)
    for (let i = 0; i < 4; i++) {
      const playable = active.locator('[data-testid="hand"] .ring-emerald-400').first();
      if (!(await playable.count())) break;
      await playable.click();
      await active.waitForTimeout(250);
      const target = active.locator(".ring-red-500").first();
      if (await target.count()) await target.click(); // targeted card: pick the first target
      await active.waitForTimeout(250);
    }
    if ((await active.locator('[data-testid="my-board"] [data-entity]').count()) > 0) minionsSeen = true;
    await active.getByTestId("end-turn").click();
    await expect(banner(other)).toContainText("Your turn");
    await expect(banner(active)).toContainText("Opponent's turn");
  }
  expect(minionsSeen).toBe(true);
  // the opponent's hand is never rendered: only a count
  await expect(a.getByTestId("hand").locator("[data-card]")).not.toHaveCount(0);
  await expect(a.getByTestId("hero-opponent")).toContainText(/hand \d+/);
});

test("a bad deck code explains what is wrong", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("skip-import").click();
  await page.getByTestId("room-input").fill(`bad-${Date.now()}`);
  await page.getByTestId("deck-code").check();
  await page.getByTestId("deck-code-input").fill("not-a-deck");
  await page.getByTestId("join").click();
  await expect(page.getByTestId("lobby-error")).toContainText(/deck/i);
});
