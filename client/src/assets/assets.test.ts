import { Blob as NodeBlob } from "node:buffer";
import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AssetManager } from "./AssetManager";
import { SaltDB } from "./db";
import { VIRTUAL_FOLDER, faceSignature, frameNameFromUrl } from "./sunwellRenderer";

let n = 0;
const fresh = () => new AssetManager(new SaltDB(`test-${n++}`));

async function makeZip(files: Record<string, string | object>): Promise<Blob> {
  const zip = new JSZip();
  for (const [name, body] of Object.entries(files)) {
    zip.file(name, typeof body === "string" ? body : JSON.stringify(body));
  }
  return zip.generateAsync({ type: "blob" });
}

const CARDS = [{ id: "CS2_029", name: "Fireball", cost: 4, type: "SPELL" }];

beforeEach(() => {
  let i = 0;
  vi.stubGlobal("URL", Object.assign(URL, {
    createObjectURL: () => `blob:test/${i++}`,
    revokeObjectURL: () => undefined,
  }));
});

describe("pack import", () => {
  it("stores files under the namespaced keys and writes a manifest", async () => {
    const m = fresh();
    await m.init();
    expect(m.hasPack).toBe(false);
    const report = await m.importPack(await makeZip({
      "cards.json": CARDS,
      "art/CS2_029.jpg": "jpgdata",
      "frames/base-spell.png": "png",
      "audio/VO_CS2_029_Play_01.ogg": "ogg",
      "audio/VO_CS2_029_Attack_02.ogg": "ogg",
    }));
    expect(m.hasPack).toBe(true);
    expect(report.manifest.counts).toEqual({ art: 1, frames: 1, audio: 2, cards: 1 });
    expect(m.cardMeta("CS2_029")?.name).toBe("Fireball");
    expect(await m.db.files.get("art:CS2_029")).toBeTruthy();
    expect(await m.db.files.get("frame:base-spell.png")).toBeTruthy();
    expect(await m.db.files.get("audio:CS2_029:Play")).toBeTruthy();
    expect(await m.db.files.get("audio:CS2_029:Attack")).toBeTruthy();
    expect(report.warnings).toEqual([]);
  });

  it("rejects a zip without cards.json and warns about missing parts", async () => {
    const m = fresh();
    await expect(m.importPack(await makeZip({ "art/X.jpg": "x" }))).rejects.toThrow(/cards\.json/);
    const r = await m.importPack(await makeZip({ "cards.json": CARDS }));
    expect(r.warnings.length).toBe(3);
  });

  it("persists across a new manager on the same database", async () => {
    const db = new SaltDB("persist");
    const a = new AssetManager(db);
    await a.importPack(await makeZip({ "cards.json": CARDS }));
    const b = new AssetManager(new SaltDB("persist"));
    await b.init();
    expect(b.hasPack).toBe(true);
  });

  it("clear() removes the pack", async () => {
    const m = fresh();
    await m.importPack(await makeZip({ "cards.json": CARDS }));
    await m.clear();
    expect(m.hasPack).toBe(false);
    expect(await m.db.files.count()).toBe(0);
  });
});

describe("tier 2 caches", () => {
  it("reuses one object URL per asset", async () => {
    const m = fresh();
    await m.importPack(await makeZip({ "cards.json": CARDS, "art/CS2_029.jpg": "x" }));
    // jsdom's Blob does not survive the fake IndexedDB's structured clone; a real browser does.
    await m.db.files.put({ key: "art:CS2_029", value: new NodeBlob(["x"], { type: "image/jpeg" }) });
    const a = await m.artUrl("CS2_029");
    const b = await m.artUrl("CS2_029");
    expect(a).toBeTruthy();
    expect(a).toBe(b);
    expect(await m.artUrl("NOPE")).toBeNull();
  });

  it("cardImage is null without a pack (fallback path) and never throws", async () => {
    const m = fresh();
    const face = { cardId: "CS2_029", cost: 4, atk: 0, hp: 0, silenced: false, damaged: false };
    expect(await m.cardImage(face)).toBeNull();
    await m.importPack(await makeZip({ "cards.json": CARDS }));
    expect(await m.cardImage(face)).toBeNull(); // no frames -> renderer unavailable
  });

  it("playVoice is a silent no-op without audio", async () => {
    const m = fresh();
    await expect(m.playVoice("CS2_029", "Play")).resolves.toBeUndefined();
  });
});

describe("sunwell helpers", () => {
  it("builds the composite cache key from the state signature", () => {
    expect(faceSignature({ cardId: "A", cost: 3, atk: 2, hp: 5, silenced: false, damaged: true }))
      .toBe("A_3_2_5_false_true");
  });
  it("maps virtual frame URLs to filenames", () => {
    expect(frameNameFromUrl(`${VIRTUAL_FOLDER}base-minion.png`)).toBe("base-minion.png");
    expect(frameNameFromUrl("https://example.com/x.png")).toBeNull();
  });
});

describe("sunwell browser shims", () => {
  it("inlines linebreak's trie instead of reading it with fs", async () => {
    const { inlineLinebreakTrie } = await import("../../build/inlineLinebreak");
    const src = "fs = require('fs'); data = base64.toByteArray(fs.readFileSync(__dirname + '/classes.trie', 'base64'));";
    const out = inlineLinebreakTrie(src, "QUJD");
    expect(out).not.toContain("readFileSync");
    expect(out).toContain('"QUJD"');
  });
});
