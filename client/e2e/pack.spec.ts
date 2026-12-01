import fs from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";
import JSZip from "jszip";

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
  const zip = new JSZip();
  zip.file("cards.json", JSON.stringify([{
    id: "CS2_182", dbfId: 1, name: "Chillwind Yeti", text: "", type: "MINION",
    cardClass: "NEUTRAL", rarity: "COMMON", cost: 4, attack: 4, health: 5, set: "CORE",
  }]));
  for (const f of fs.readdirSync(FRAMES)) zip.file(`frames/${f}`, fs.readFileSync(path.join(FRAMES, f)));
  const file = info.outputPath("pack.zip");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer" }));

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
    return { a: a?.startsWith("data:image/png"), same: a === b, hurtDiffers: hurt !== a,
             size: window.__saltAssets.compositeCacheSize };
  });
  expect(r).toEqual({ a: true, same: true, hurtDiffers: true, size: 2 });
  expect(errors).toEqual([]);
});
