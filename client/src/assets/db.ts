import Dexie, { type Table } from "dexie";

/** One key/value table; keys are namespaced: meta:cards, art:{ID}, frame:{FILE},
 *  audio:{ID}:{TYPE}, pack:manifest. Values are Blobs or JSON. */
export interface KV {
  key: string;
  value: Blob | unknown;
}

export interface SavedDeck {
  id?: number;
  name: string;
  deckCode: string;
  updated: number;
}

export class SaltDB extends Dexie {
  files!: Table<KV, string>;
  decks!: Table<SavedDeck, number>;

  constructor(name = "saltstone") {
    super(name);
    this.version(1).stores({ files: "key", decks: "++id, name" });
  }
}

export const FRAME_PREFIX = "frame:";

export const keys = {
  cards: "meta:cards",
  manifest: "pack:manifest",
  art: (id: string) => `art:${id}`,
  frame: (file: string) => `${FRAME_PREFIX}${file}`,
  audio: (id: string, type: AudioType) => `audio:${id}:${type}`,
};

export type AudioType = "Play" | "Attack" | "Death";
export const AUDIO_TYPES: AudioType[] = ["Play", "Attack", "Death"];
