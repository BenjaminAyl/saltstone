import fs from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { writePack } from "./helpers";

const FRAMES = path.resolve("node_modules/sunwell/dist/assets");

declare global {
  interface Window {
    __saltAssets: {
      hasPack: boolean;
      compositeCacheSize: number;
      cardImage(f: Record<string, unknown>): Promise<string | null>;
    };
  }
}

test.skip(!fs.existsSync(FRAMES), "needs `npm install` (sunwell's local frame textures)");

test("an imported pack composites cards with Sunwell and caches them by state", async ({ page }, info) => {
  const frames = Object.fromEntries(
    fs.readdirSync(FRAMES).map((f) => [`frames/${f}`, fs.readFileSync(path.join(FRAMES, f))]),
  );
  const file = await writePack(info, "pack.zip", {
    "cards.json": JSON.stringify([{
      id: "CS2_182", dbfId: 1, name: "Chillwind Yeti", text: "", type: "MINION",
      cardClass: "NEUTRAL", rarity: "COMMON", cost: 4, attack: 4, health: 5, set: "CORE",
    }]),
    ...frames,
  });

  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByTestId("pack-input").setInputFiles(file);
  await page.waitForFunction(() => window.__saltAssets?.hasPack, null, { timeout: 30_000 });

  const r = await page.evaluate(async () => {
    const face = { cardId: "CS2_182", cost: 4, atk: 4, hp: 5, silenced: false, damaged: false };
    const a = await window.__saltAssets.cardImage(face);
    const b = await window.__saltAssets.cardImage(face);
    const hurt = await window.__saltAssets.cardImage({ ...face, hp: 2, damaged: true });
    return { a: a?.startsWith("blob:"), same: a === b, hurtDiffers: hurt !== a,
             size: window.__saltAssets.compositeCacheSize };
  });
  expect(r).toEqual({ a: true, same: true, hurtDiffers: true, size: 2 });
  expect(errors).toEqual([]);
});
