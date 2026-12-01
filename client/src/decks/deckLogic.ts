import { type FormatType, decode, encode } from "deckstrings";

import type { HsCard } from "../assets/sunwellRenderer";
import heroes from "./heroes.json";

export type ClassName = keyof typeof heroes;
export const CLASSES = Object.keys(heroes) as ClassName[];
export const HERO_DBF: Record<ClassName, number> = heroes;
export const DECK_SIZE = 30;

/** dbfId -> copies. Insertion order is irrelevant; display sorts by cost then name. */
export interface Deck {
  cls: ClassName;
  counts: Map<number, number>;
}

export interface Problem { code: string; message: string; cards?: string[] }

/** Collection order: cheapest first, then by name. */
export const byCostThenName = (a?: HsCard, b?: HsCard): number =>
  (a?.cost ?? 99) - (b?.cost ?? 99) || (a?.name ?? "").localeCompare(b?.name ?? "");

export const emptyDeck = (cls: ClassName): Deck => ({ cls, counts: new Map() });
export const total = (d: Deck): number => [...d.counts.values()].reduce((a, b) => a + b, 0);
export const limitFor = (c: HsCard): number => (c.rarity === "LEGENDARY" ? 1 : 2);
export const classAllowed = (c: HsCard, cls: ClassName): boolean =>
  c.cardClass === "NEUTRAL" || c.cardClass === cls;

export function canAdd(d: Deck, c: HsCard): { ok: true } | { ok: false; reason: string } {
  if (c.dbfId === undefined) return { ok: false, reason: "Unknown card" };
  if (!classAllowed(c, d.cls)) return { ok: false, reason: `${c.name} belongs to another class` };
  if (total(d) >= DECK_SIZE) return { ok: false, reason: "The deck is full (30 cards)" };
  const have = d.counts.get(c.dbfId) ?? 0;
  if (have >= limitFor(c)) {
    return { ok: false, reason: c.rarity === "LEGENDARY" ? "Only one copy of a Legendary" : "At most two copies" };
  }
  return { ok: true };
}

/** Immutable updates so React state stays simple. */
export function addCard(d: Deck, c: HsCard): Deck {
  if (!canAdd(d, c).ok) return d;
  const counts = new Map(d.counts);
  counts.set(c.dbfId!, (counts.get(c.dbfId!) ?? 0) + 1);
  return { ...d, counts };
}

export function removeCard(d: Deck, dbfId: number): Deck {
  const have = d.counts.get(dbfId) ?? 0;
  if (have === 0) return d;
  const counts = new Map(d.counts);
  if (have === 1) counts.delete(dbfId);
  else counts.set(dbfId, have - 1);
  return { ...d, counts };
}

/** Mana curve: index 0..6 are costs 0..6, index 7 is 7+. */
export function curve(d: Deck, byDbf: Map<number, HsCard>): number[] {
  const out = new Array<number>(8).fill(0);
  for (const [dbf, n] of d.counts) out[Math.min(byDbf.get(dbf)?.cost ?? 0, 7)] += n;
  return out;
}

/** Same rules, same codes as the server's decks.py (the server stays the authority). */
export function validate(d: Deck, byDbf: Map<number, HsCard>): Problem[] {
  const problems: Problem[] = [];
  const unknown: string[] = [];
  const many: string[] = [];
  const wrongClass: string[] = [];
  for (const [dbf, n] of d.counts) {
    const c = byDbf.get(dbf);
    if (!c) { unknown.push(`dbfId ${dbf}`); continue; }
    if (n > limitFor(c)) many.push(`${c.name} (x${n}, max ${limitFor(c)})`);
    if (!classAllowed(c, d.cls)) wrongClass.push(c.name ?? String(dbf));
  }
  if (unknown.length) problems.push({ code: "CARD_NOT_IN_POOL", message: "Cards outside Basic/Classic", cards: unknown });
  if (many.length) problems.push({ code: "TOO_MANY_COPIES", message: "Too many copies", cards: many });
  if (wrongClass.length) problems.push({ code: "WRONG_CLASS", message: "Cards from another class", cards: wrongClass });
  if (!unknown.length && total(d) !== DECK_SIZE) {
    problems.push({ code: "WRONG_DECK_SIZE", message: `Deck has ${total(d)} cards, needs ${DECK_SIZE}` });
  }
  return problems;
}

export function toDeckCode(d: Deck): string {
  return encode({
    cards: [...d.counts].map(([dbf, n]) => [dbf, n] as [number, number]),
    heroes: [HERO_DBF[d.cls]],
    format: 1 as FormatType, // FT_WILD: the format flag is ignored by the server
  });
}

export class DeckCodeError extends Error {}

/** Parse a deck code. Cards missing from `byDbf` are returned in `unknown`, not dropped silently. */
export function fromDeckCode(code: string): { deck: Deck; unknown: number[] } {
  let raw: ReturnType<typeof decode>;
  try {
    raw = decode(code.trim());
  } catch {
    throw new DeckCodeError("That is not a valid deck code");
  }
  const cls = CLASSES.find((c) => HERO_DBF[c] === raw.heroes[0]);
  if (!cls) throw new DeckCodeError("That deck's hero is not one of the nine classes");
  return { deck: { cls, counts: new Map(raw.cards.map(([dbf, n]) => [dbf, n])) }, unknown: [] };
}

export function splitKnown(d: Deck, byDbf: Map<number, HsCard>): { deck: Deck; unknown: number[] } {
  const counts = new Map<number, number>();
  const unknown: number[] = [];
  for (const [dbf, n] of d.counts) (byDbf.has(dbf) ? counts.set(dbf, n) : unknown.push(dbf));
  return { deck: { ...d, counts }, unknown };
}
