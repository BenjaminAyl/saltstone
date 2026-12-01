import { describe, expect, it } from "vitest";

import type { HsCard } from "../assets/sunwellRenderer";
import {
  DeckCodeError, addCard, canAdd, curve, emptyDeck, fromDeckCode, removeCard, splitKnown, toDeckCode, total, validate,
} from "./deckLogic";

const card = (dbfId: number, over: Partial<HsCard> = {}): HsCard =>
  ({ id: `C${dbfId}`, dbfId, name: `Card ${dbfId}`, cardClass: "NEUTRAL", rarity: "COMMON", cost: dbfId % 9, ...over });

const POOL = [
  card(1), card(2), card(3, { cardClass: "MAGE" }), card(4, { cardClass: "DRUID" }),
  card(5, { rarity: "LEGENDARY" }), ...Array.from({ length: 20 }, (_, i) => card(100 + i)),
];
const byDbf = new Map(POOL.map((c) => [c.dbfId!, c]));

// A deck code produced by the Python server (server/starter_decks.py, Classic Midrange Druid).
const SERVER_DRUID = "AAEBAZICBiTtA5MEtwaLCPkMDEBa+wH+AdkE+wS0BeYFigaaCOQIlg0AAA==";

describe("adding and removing", () => {
  it("enforces copy limits, class and size", () => {
    let d = emptyDeck("MAGE");
    d = addCard(addCard(d, POOL[0]), POOL[0]);
    expect(canAdd(d, POOL[0])).toEqual({ ok: false, reason: "At most two copies" });
    expect(canAdd(d, POOL[3]).ok).toBe(false); // druid card in a mage deck
    expect(canAdd(d, POOL[2]).ok).toBe(true);
    d = addCard(d, POOL[4]);
    expect(canAdd(d, POOL[4])).toEqual({ ok: false, reason: "Only one copy of a Legendary" });
    POOL.slice(5).forEach((c) => { d = addCard(addCard(d, c), c); });
    expect(total(d)).toBe(30);
    expect(canAdd(d, POOL[1])).toEqual({ ok: false, reason: "The deck is full (30 cards)" });
  });

  it("removeCard drops one copy and the entry at zero", () => {
    let d = addCard(addCard(emptyDeck("MAGE"), POOL[0]), POOL[0]);
    d = removeCard(d, 1);
    expect(d.counts.get(1)).toBe(1);
    d = removeCard(removeCard(d, 1), 1);
    expect(d.counts.has(1)).toBe(false);
  });

  it("builds the mana curve with 7+ bucketed", () => {
    const d = addCard(addCard(emptyDeck("MAGE"), card(7, { cost: 9 })), card(1, { cost: 2 }));
    const c = curve(d, new Map([[7, card(7, { cost: 9 })], [1, card(1, { cost: 2 })]]));
    expect(c[2]).toBe(1);
    expect(c[7]).toBe(1);
  });
});

describe("validation mirrors the server", () => {
  it("reports every problem at once with the server's codes", () => {
    const d = { cls: "WARRIOR" as const, counts: new Map([[3, 3], [5, 2], [999, 1]]) };
    const codes = validate(d, byDbf).map((p) => p.code).sort();
    expect(codes).toEqual(["CARD_NOT_IN_POOL", "TOO_MANY_COPIES", "WRONG_CLASS"]);
    const short = validate({ cls: "MAGE", counts: new Map([[1, 2]]) }, byDbf).map((p) => p.code);
    expect(short).toEqual(["WRONG_DECK_SIZE"]);
  });
});

describe("deck codes", () => {
  it("round-trips", () => {
    const d = addCard(addCard(emptyDeck("MAGE"), POOL[0]), POOL[2]);
    const back = fromDeckCode(toDeckCode(d)).deck;
    expect(back.cls).toBe("MAGE");
    expect([...back.counts]).toEqual([...d.counts]);
  });

  it("decodes a code the Python server generated", () => {
    const { deck } = fromDeckCode(SERVER_DRUID);
    expect(deck.cls).toBe("DRUID");
    expect(total(deck)).toBe(30);
    expect(toDeckCode(deck)).toBeTruthy();
  });

  it("rejects garbage and keeps unknown cards visible", () => {
    expect(() => fromDeckCode("nope")).toThrow(DeckCodeError);
    const { deck } = fromDeckCode(SERVER_DRUID);
    const { unknown } = splitKnown(deck, new Map());
    expect(unknown.length).toBeGreaterThan(0);
  });
});
