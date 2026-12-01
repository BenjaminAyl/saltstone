import fs from "node:fs";
import path from "node:path";

import { type Browser, type Locator, type Page, type TestInfo, expect } from "@playwright/test";
import JSZip from "jszip";

export const banner = (p: Page) => p.getByTestId("turn-banner");

/** Open the lobby, skipping the pack import (text cards). */
export async function openLobby(page: Page) {
  await page.goto("/");
  await page.getByTestId("skip-import").click();
}

/** Join a room with one of the ready-made decks (its key, e.g. "druid", "zoo"). */
export async function join(page: Page, room: string, deck: string, name: string) {
  await openLobby(page);
  await page.getByTestId("room-input").fill(room);
  await page.getByTestId("name-input").fill(name);
  await page.getByTestId("starter-select").selectOption(deck);
  await page.getByTestId("join").click();
}

/** Two players in a fresh room, past the mulligan. */
export async function startMatch(browser: Browser, prefix: string): Promise<[Page, Page]> {
  const room = `${prefix}-${Date.now()}`;
  const viewport = { width: 1280, height: 900 };
  const a = await (await browser.newContext({ viewport })).newPage();
  const b = await (await browser.newContext({ viewport })).newPage();
  await join(a, room, "druid", "Alice");
  await join(b, room, "warrior", "Bob");
  for (const p of [a, b]) await p.getByTestId("confirm-mulligan").click();
  await expect(banner(a)).toContainText(/Your turn|Opponent's turn/);
  return [a, b];
}

export const activePage = async (a: Page, b: Page) =>
  (await banner(a).textContent())!.includes("Your turn") ? a : b;

/** Wait for the event animations to finish. */
export const idle = (p: Page) => expect(p.getByTestId("game")).toHaveAttribute("data-busy", "false");

/** Click the first playable card, answering a Choose One and picking the first target if asked.
 *  Returns false when nothing is playable. */
export async function playOneByClick(p: Page): Promise<boolean> {
  await idle(p);
  const playable = p.locator('[data-testid="hand"] .ring-emerald-400').first();
  if (!(await playable.count())) return false;
  await playable.click();
  const option = p.getByRole("button", { name: /Option 1/ });
  if (await option.count()) await option.click();
  await p.waitForTimeout(250);
  const target = p.locator(".ring-red-500").first();
  if (await target.count()) await target.click();
  await p.waitForTimeout(250);
  return true;
}

export async function endTurn(active: Page) {
  await idle(active);
  await active.getByTestId("end-turn").click();
  await expect(banner(active)).toContainText("Opponent's turn");
}

export async function center(loc: Locator) {
  const b = (await loc.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

export async function dragMouse(p: Page, from: { x: number; y: number }, to: { x: number; y: number }, release = true) {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(to.x, to.y, { steps: 12 });
  if (release) await p.mouse.up();
}

/** Write a pack zip into the test's output folder and return its path. */
export async function writePack(info: TestInfo, name: string, files: Record<string, string | Buffer>) {
  const zip = new JSZip();
  for (const [file, body] of Object.entries(files)) zip.file(file, body);
  const out = info.outputPath(name);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, await zip.generateAsync({ type: "nodebuffer" }));
  return out;
}
