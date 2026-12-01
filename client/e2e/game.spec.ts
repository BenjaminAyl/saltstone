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

/** A Choose One card opens an overlay; pick its first option so play can continue. */
async function pickFirstOptionIfAsked(p: Page) {
  const option = p.getByRole("button", { name: /Option 1/ });
  if (await option.count()) await option.click();
}

test("two players mulligan, play cards and trade turns with text cards", async ({ browser }) => {
  test.setTimeout(180_000);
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
    // wait for the event animations to finish, then play what is highlighted playable
    const idle = (p: Page) => expect(p.getByTestId("game")).toHaveAttribute("data-busy", "false");
    await idle(active);
    for (let i = 0; i < 4; i++) {
      await idle(active);
      const playable = active.locator('[data-testid="hand"] .ring-emerald-400').first();
      if (!(await playable.count())) break;
      await playable.click();
      await pickFirstOptionIfAsked(active);
      await active.waitForTimeout(250);
      const target = active.locator(".ring-red-500").first();
      if (await target.count()) await target.click(); // targeted card: pick the first target
      await active.waitForTimeout(250);
    }
    if ((await active.locator('[data-testid="my-board"] [data-entity]').count()) > 0) minionsSeen = true;
    await idle(active);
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

async function dragMouse(p: Page, from: { x: number; y: number }, to: { x: number; y: number }, release = true) {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12);
  if (release) await p.mouse.up();
}

const center = async (loc: ReturnType<Page["locator"]>) => {
  const b = (await loc.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test("drag a card from hand to the board, then attack with the targeting arrow", async ({ browser }) => {
  test.setTimeout(180_000);
  const room = `drag-${Date.now()}`;
  const a = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const b = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await join(a, room, "druid", "Alice");
  await join(b, room, "warrior", "Bob");
  for (const p of [a, b]) await p.getByTestId("confirm-mulligan").click();

  let dragged = false;
  let attacked = false;
  for (let turn = 0; turn < 24 && !(dragged && attacked); turn++) {
    const active = (await banner(a).textContent())!.includes("Your turn") ? a : b;
    const idle = () => expect(active.getByTestId("game")).toHaveAttribute("data-busy", "false");
    await idle();

    // 1) attack with the arrow, if something on my board is ready
    const ready = active.locator('[data-testid="my-board"] .ring-emerald-400').first();
    if (!attacked && (await ready.count())) {
      const from = await center(ready);
      await dragMouse(active, from, { x: from.x, y: from.y - 120 }, false);
      await expect(active.getByTestId("targeting-arrow")).toBeVisible();
      const target = active.locator(".ring-red-500").first();
      await expect(target).toBeVisible();
      await dragMouse(active, { x: from.x, y: from.y - 120 }, await center(target));
      await expect(active.getByTestId("floater").first()).toBeVisible();
      await expect(active.getByTestId("targeting-arrow")).toHaveCount(0);
      attacked = true;
      await idle();
    }

    // 2) play cards: the first one by dragging it onto the board, the rest by clicking
    for (let n = 0; n < 5; n++) {
      await idle();
      const playable = active.locator('[data-testid="hand"] .ring-emerald-400');
      if (!(await playable.count())) break;
      const handCount = await active.locator('[data-testid="hand"] [data-card]').count();
      if (!dragged) {
        await dragMouse(active, await center(playable.first()), { x: 640, y: 380 });
        await active.waitForTimeout(400);
        await idle();
        if ((await active.locator('[data-testid="hand"] [data-card]').count()) < handCount) {
          dragged = true;
          continue;
        }
        await active.keyboard.press("Escape"); // a targeted card: arrow mode, cancelled
      }
      await idle();
      const again = active.locator('[data-testid="hand"] .ring-emerald-400');
      if (!(await again.count())) break;
      await again.first().click();
      await pickFirstOptionIfAsked(active);
      const red = active.locator(".ring-red-500").first();
      await active.waitForTimeout(250);
      if (await red.count()) await red.click();
      await active.waitForTimeout(250);
    }
    await idle();
    await active.getByTestId("end-turn").click();
    await expect(banner(active)).toContainText("Opponent's turn");
  }
  expect(dragged, "a card was played by dragging it onto the board").toBe(true);
  expect(attacked, "an attack was made with the targeting arrow").toBe(true);
});
