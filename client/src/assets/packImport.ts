import JSZip from "jszip";

import { type AudioType, type KV, type SaltDB, keys } from "./db";

export interface PackManifest {
  version: number;
  fileCount: number;
  importedAt: number;
  sourceBuild?: string;
  counts: { art: number; frames: number; audio: number; cards: number };
}

export interface ImportReport {
  manifest: PackManifest;
  warnings: string[];
}

const ART_RE = /^art\/([A-Za-z0-9_]+)\.(jpg|jpeg|png)$/i;
const AUDIO_RE = /^audio\/VO_([A-Za-z0-9_]+?)_(Play|Attack|Death)_\d+\.ogg$/i;
const FRAME_RE = /^frames\/(.+)$/;
const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", ogg: "audio/ogg",
  ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2",
};

function mimeOf(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return MIME[ext] ?? "application/octet-stream";
}

/** Unpack a user-supplied .zip into IndexedDB. Replaces any existing pack. */
export async function importPack(
  file: Blob,
  db: SaltDB,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportReport> {
  const zip = await JSZip.loadAsync(file);
  const warnings: string[] = [];
  const entries = Object.values(zip.files).filter((f) => !f.dir);

  const cardsEntry = entries.find((f) => f.name === "cards.json");
  if (!cardsEntry) throw new Error("This zip has no cards.json at its top level");
  let cards: unknown;
  try {
    cards = JSON.parse(await cardsEntry.async("string"));
  } catch {
    throw new Error("cards.json is not valid JSON");
  }
  if (!Array.isArray(cards)) throw new Error("cards.json must be a JSON array");

  let sourceBuild: string | undefined;
  const manifestEntry = entries.find((f) => f.name === "manifest.json");
  if (manifestEntry) {
    try {
      sourceBuild = String(JSON.parse(await manifestEntry.async("string")).build ?? "") || undefined;
    } catch {
      warnings.push("manifest.json could not be read; continuing without it");
    }
  }

  await db.files.clear();
  const counts = { art: 0, frames: 0, audio: 0, cards: cards.length };
  await db.files.put({ key: keys.cards, value: cards });

  const work = entries.filter((f) => f.name !== "cards.json" && f.name !== "manifest.json");
  let done = 0;
  let batch: KV[] = [];
  const flush = async () => {
    if (batch.length) await db.files.bulkPut(batch); // one transaction per batch, not per file
    batch = [];
  };
  for (const entry of work) {
    let m: RegExpMatchArray | null;
    let key: string | null = null;
    if ((m = entry.name.match(ART_RE))) {
      key = keys.art(m[1]);
      counts.art++;
    } else if ((m = entry.name.match(AUDIO_RE))) {
      key = keys.audio(m[1], (m[2][0].toUpperCase() + m[2].slice(1).toLowerCase()) as AudioType);
      counts.audio++;
    } else if ((m = entry.name.match(FRAME_RE))) {
      key = keys.frame(m[1]);
      counts.frames++;
    }
    if (key) {
      const blob = await entry.async("blob");
      batch.push({ key, value: blob.slice(0, blob.size, mimeOf(entry.name)) }); // retype without copying
      if (batch.length >= 200) await flush();
    }
    onProgress?.(++done, work.length);
  }
  await flush();

  if (counts.art === 0) warnings.push("No card art found: cards will use the text fallback");
  if (counts.frames === 0) warnings.push("No frames found: composited cards are unavailable");
  if (counts.audio === 0) warnings.push("No audio found: the game will be silent");

  const manifest: PackManifest = {
    version: 1,
    fileCount: counts.art + counts.frames + counts.audio + 1,
    importedAt: Date.now(),
    sourceBuild,
    counts,
  };
  await db.files.put({ key: keys.manifest, value: manifest });
  return { manifest, warnings };
}
