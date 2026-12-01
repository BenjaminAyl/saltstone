import { useEffect, useMemo, useState } from "react";

import { assets } from "../assets/AssetManager";
import type { SavedDeck } from "../assets/db";
import type { HsCard } from "../assets/sunwellRenderer";
import { useAssetState } from "../assets/useAssets";
import { Card } from "../components/Card";
import {
  CLASSES, type ClassName, DECK_SIZE, DeckCodeError, addCard, canAdd, classAllowed, curve, emptyDeck,
  fromDeckCode, removeCard, splitKnown, toDeckCode, total, validate, type Deck,
} from "./deckLogic";
import { deleteDeck, listDecks, saveDeck } from "./deckStore";

const RARITY: Record<string, string> = {
  LEGENDARY: "text-orange-300", EPIC: "text-purple-300", RARE: "text-sky-300", COMMON: "text-stone-100", FREE: "text-stone-400",
};
const COSTS = [0, 1, 2, 3, 4, 5, 6, 7];

interface Props {
  onClose: () => void;
  /** Hand the finished deck code back to the lobby. */
  onUse: (code: string) => void;
}

export function DeckBuilder({ onClose, onUse }: Props) {
  const { manifest } = useAssetState();
  const cards = useMemo(() => assets.allCards().filter((c) => c.dbfId !== undefined && c.type !== "HERO" && c.type !== "HERO_POWER"), [manifest]);
  const byDbf = useMemo(() => new Map(cards.map((c) => [c.dbfId!, c])), [cards]);

  const [deck, setDeck] = useState<Deck>(() => emptyDeck("DRUID"));
  const [name, setName] = useState("New deck");
  const [savedId, setSavedId] = useState<number | undefined>();
  const [saved, setSaved] = useState<SavedDeck[]>([]);
  const [search, setSearch] = useState("");
  const [cost, setCost] = useState<number | null>(null);
  const [hover, setHover] = useState<HsCard | null>(null);
  const [importText, setImportText] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const refresh = () => void listDecks().then(setSaved);
  useEffect(refresh, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards
      .filter((c) => classAllowed(c, deck.cls))
      .filter((c) => cost === null || (cost === 7 ? (c.cost ?? 0) >= 7 : c.cost === cost))
      .filter((c) => !q || (c.name ?? "").toLowerCase().includes(q))
      .sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || (a.name ?? "").localeCompare(b.name ?? ""));
  }, [cards, deck.cls, search, cost]);

  const rows = [...deck.counts]
    .map(([dbf, n]) => ({ c: byDbf.get(dbf), dbf, n }))
    .sort((a, b) => (a.c?.cost ?? 99) - (b.c?.cost ?? 99) || (a.c?.name ?? "").localeCompare(b.c?.name ?? ""));
  const problems = validate(deck, byDbf);
  const bars = curve(deck, byDbf);
  const tallest = Math.max(1, ...bars);

  const pickClass = (cls: ClassName) => {
    // switching class drops cards that no longer fit instead of leaving an illegal deck
    const kept = new Map([...deck.counts].filter(([dbf]) => { const c = byDbf.get(dbf); return c && classAllowed(c, cls); }));
    const dropped = deck.counts.size - kept.size;
    setDeck({ cls, counts: kept });
    setNote(dropped ? `Removed ${dropped} card${dropped > 1 ? "s" : ""} that don't fit ${cls.toLowerCase()}` : null);
  };

  const doImport = (code: string) => {
    try {
      const { deck: d } = fromDeckCode(code);
      const { deck: known, unknown } = splitKnown(d, byDbf);
      setDeck(known);
      setSavedId(undefined);
      setNote(unknown.length ? `${unknown.length} card(s) in that code are not in your pack and were skipped` : "Imported");
      setImportText("");
    } catch (e) {
      setNote(e instanceof DeckCodeError ? e.message : "Could not import that code");
    }
  };

  const code = total(deck) > 0 ? toDeckCode(deck) : "";
  const doSave = async () => {
    setSavedId(await saveDeck(name, code, savedId));
    refresh();
    setNote("Saved");
  };

  if (!manifest) {
    return (
      <div className="max-w-xl mx-auto mt-20 p-6 bg-stone-900 border border-stone-700 rounded-xl space-y-3" data-testid="builder-nopack">
        <h1 className="text-2xl font-bold">Deck builder</h1>
        <p className="text-stone-300 text-sm">The builder lists cards from your asset pack. Import a pack in settings, or paste a deck code in the lobby.</p>
        <button onClick={onClose} className="px-3 py-2 rounded bg-stone-700">Back</button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-4 grid gap-4 md:grid-cols-[1fr_16rem_20rem]" data-testid="builder">
      <section className="space-y-3 min-w-0">
        <div className="flex flex-wrap gap-1" role="tablist">
          {CLASSES.map((c) => (
            <button key={c} role="tab" aria-selected={deck.cls === c} onClick={() => pickClass(c)} data-testid={`class-${c}`}
              className={`px-2 py-1 rounded text-xs ${deck.cls === c ? "bg-amber-600" : "bg-stone-800 hover:bg-stone-700"}`}>
              {c[0] + c.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search cards" data-testid="card-search"
            className="px-2 py-1 rounded bg-stone-800 border border-stone-600 text-sm" />
          <div className="flex gap-1">
            <button onClick={() => setCost(null)} className={`px-2 py-1 rounded text-xs ${cost === null ? "bg-sky-700" : "bg-stone-800"}`}>All</button>
            {COSTS.map((n) => (
              <button key={n} onClick={() => setCost(n)} className={`w-7 py-1 rounded text-xs ${cost === n ? "bg-sky-700" : "bg-stone-800"}`}>{n === 7 ? "7+" : n}</button>
            ))}
          </div>
        </div>
        <ul className="max-h-[70vh] overflow-y-auto divide-y divide-stone-800 border border-stone-800 rounded" data-testid="card-list">
          {visible.map((c) => {
            const ok = canAdd(deck, c).ok;
            const have = deck.counts.get(c.dbfId!) ?? 0;
            return (
              <li key={c.dbfId} onMouseEnter={() => setHover(c)} onClick={() => ok && setDeck(addCard(deck, c))} data-testid={`pool-${c.id}`}
                title={ok ? "Click to add" : (canAdd(deck, c) as { reason: string }).reason}
                className={`flex items-center gap-2 px-2 py-1 text-sm ${ok ? "cursor-pointer hover:bg-stone-800" : "opacity-40"}`}>
                <span className="w-6 h-6 rounded-full bg-sky-700 grid place-items-center text-xs font-bold">{c.cost}</span>
                <span className={`flex-1 truncate ${RARITY[c.rarity ?? "COMMON"] ?? ""}`}>{c.name ?? c.id}</span>
                {have > 0 && <span className="text-xs text-amber-300">×{have}</span>}
              </li>
            );
          })}
        </ul>
      </section>

      <aside className="hidden md:flex flex-col items-center gap-2">
        {hover && (
          <Card size="mulligan" card={{ entityId: -1, cardId: hover.id, cost: hover.cost, atk: hover.attack, health: hover.health, type: hover.type }} />
        )}
      </aside>

      <section className="space-y-3" data-testid="deck-panel">
        <div className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} data-testid="deck-name"
            className="flex-1 px-2 py-1 rounded bg-stone-800 border border-stone-600 text-sm" />
          <span className={`self-center text-sm font-semibold ${total(deck) === DECK_SIZE ? "text-emerald-400" : "text-stone-300"}`} data-testid="deck-count">
            {total(deck)}/{DECK_SIZE}
          </span>
        </div>
        <div className="flex items-end gap-1 h-12" aria-label="Mana curve">
          {bars.map((n, i) => (
            <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
              <div className="w-full bg-sky-600 rounded-t" style={{ height: `${(n / tallest) * 100}%` }} />
              <span className="text-[10px] text-stone-400">{i === 7 ? "7+" : i}</span>
            </div>
          ))}
        </div>
        <ul className="max-h-[40vh] overflow-y-auto text-sm" data-testid="deck-list">
          {rows.map(({ c, dbf, n }) => (
            <li key={dbf} onClick={() => setDeck(removeCard(deck, dbf))} title="Click to remove"
              className="flex items-center gap-2 px-2 py-0.5 cursor-pointer hover:bg-stone-800">
              <span className="w-5 text-center text-sky-300">{c?.cost ?? "?"}</span>
              <span className={`flex-1 truncate ${RARITY[c?.rarity ?? "COMMON"] ?? ""}`}>{c?.name ?? `dbfId ${dbf}`}</span>
              <span className="text-stone-400">×{n}</span>
            </li>
          ))}
        </ul>
        {problems.length > 0 && total(deck) > 0 && (
          <ul className="text-xs text-amber-300 space-y-0.5" data-testid="problems">
            {problems.map((p) => <li key={p.code}>{p.message}{p.cards ? `: ${p.cards.join(", ")}` : ""}</li>)}
          </ul>
        )}
        {note && <p className="text-xs text-stone-400" data-testid="builder-note">{note}</p>}

        <div className="flex flex-wrap gap-2">
          <button onClick={() => void doSave()} disabled={!total(deck)} className="px-3 py-1 rounded bg-stone-700 text-sm disabled:opacity-40" data-testid="save-deck">Save</button>
          <button onClick={() => void navigator.clipboard?.writeText(code).then(() => setNote("Deck code copied"))} disabled={!code}
            className="px-3 py-1 rounded bg-stone-700 text-sm disabled:opacity-40" data-testid="copy-code">Copy code</button>
          <button onClick={() => onUse(code)} disabled={problems.length > 0} className="px-3 py-1 rounded bg-emerald-600 text-sm disabled:opacity-40" data-testid="use-deck">Use this deck</button>
          <button onClick={onClose} className="px-3 py-1 rounded bg-stone-800 text-sm" data-testid="builder-back">Back</button>
        </div>

        <div className="space-y-1">
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={2} placeholder="Paste a deck code to import" data-testid="import-code"
            className="w-full px-2 py-1 rounded bg-stone-800 border border-stone-600 text-xs font-mono" />
          <button onClick={() => doImport(importText)} disabled={!importText.trim()} className="px-3 py-1 rounded bg-stone-700 text-sm disabled:opacity-40" data-testid="import-deck">Import</button>
        </div>

        {saved.length > 0 && (
          <div>
            <h3 className="text-xs uppercase text-stone-500 mb-1">Saved decks</h3>
            <ul className="text-sm space-y-0.5" data-testid="saved-decks">
              {saved.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <button className="flex-1 text-left truncate hover:underline" onClick={() => { doImport(s.deckCode); setName(s.name); setSavedId(s.id); }}>{s.name}</button>
                  <button className="text-red-400 text-xs" onClick={() => void deleteDeck(s.id!).then(refresh)} aria-label={`Delete ${s.name}`}>delete</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
