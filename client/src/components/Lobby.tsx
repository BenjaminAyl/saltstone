import { useEffect, useState } from "react";

import type { SavedDeck } from "../assets/db";
import { listDecks } from "../decks/deckStore";

import type { JoinOptions, Status } from "../net/useGameSocket";
import type { RoomInfo } from "../net/protocol";

function stored(key: string, make: () => string): string {
  try {
    const v = sessionStorage.getItem(key) ?? make();
    sessionStorage.setItem(key, v);
    return v;
  } catch {
    return make();
  }
}
const rand = () => Math.random().toString(36).slice(2, 8);

interface Props {
  status: Status;
  room: RoomInfo | null;
  error: { code: string; message: string; problems?: { message: string; cards?: string[] }[] } | null;
  onJoin: (o: JoinOptions) => void;
  onOpenBuilder: () => void;
  /** A deck code handed back from the builder. */
  presetCode?: string;
}

export function Lobby({ status, room, error, onJoin, onOpenBuilder, presetCode }: Props) {
  const [roomId, setRoomId] = useState(() => new URLSearchParams(location.search).get("room") ?? `room-${rand()}`);
  const [name, setName] = useState(() => stored("saltstone.name", () => "Player"));
  const [deckMode, setDeckMode] = useState<"druid" | "warrior" | "code">(presetCode ? "code" : "druid");
  const [code, setCode] = useState(presetCode ?? "");
  const [saved, setSaved] = useState<SavedDeck[]>([]);
  useEffect(() => { void listDecks().then(setSaved).catch(() => undefined); }, []);
  useEffect(() => { if (presetCode) { setCode(presetCode); setDeckMode("code"); } }, [presetCode]);
  const playerId = stored("saltstone.playerId", () => `p-${rand()}`);
  const joined = status === "open" || status === "connecting";

  return (
    <div className="max-w-md mx-auto mt-20 p-6 bg-stone-900 border border-stone-700 rounded-xl space-y-4" data-testid="lobby">
      <h1 className="text-3xl font-bold tracking-wide">saltstone</h1>
      <label className="block text-sm">Room
        <input value={roomId} onChange={(e) => setRoomId(e.target.value)} data-testid="room-input"
          className="mt-1 w-full px-2 py-1 rounded bg-stone-800 border border-stone-600" />
      </label>
      <label className="block text-sm">Name
        <input value={name} onChange={(e) => setName(e.target.value)} data-testid="name-input"
          className="mt-1 w-full px-2 py-1 rounded bg-stone-800 border border-stone-600" />
      </label>
      <fieldset className="text-sm space-y-1">
        <legend className="mb-1">Deck</legend>
        {(["druid", "warrior", "code"] as const).map((m) => (
          <label key={m} className="flex items-center gap-2">
            <input type="radio" name="deck" checked={deckMode === m} onChange={() => setDeckMode(m)} data-testid={`deck-${m}`} />
            {m === "druid" ? "Classic Midrange Druid" : m === "warrior" ? "Classic Control Warrior" : "Paste a deck code"}
          </label>
        ))}
        {saved.length > 0 && (
          <select data-testid="saved-select" value="" onChange={(e) => {
            const d = saved.find((x) => String(x.id) === e.target.value);
            if (d) { setCode(d.deckCode); setDeckMode("code"); }
          }} className="w-full px-2 py-1 rounded bg-stone-800 border border-stone-600">
            <option value="">Load a saved deck…</option>
            {saved.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        <button type="button" onClick={onOpenBuilder} data-testid="open-builder" className="text-amber-300 underline text-sm">Open the deck builder</button>
        {deckMode === "code" && (
          <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={3} data-testid="deck-code-input"
            className="w-full px-2 py-1 rounded bg-stone-800 border border-stone-600 text-xs font-mono" />
        )}
      </fieldset>
      <button disabled={joined} data-testid="join" onClick={() => onJoin({
        roomId: roomId.trim(), playerId, name,
        ...(deckMode === "code" ? { deckCode: code.trim() } : { starter: deckMode }),
      })} className="w-full py-2 rounded bg-emerald-600 disabled:opacity-50 font-semibold">
        {joined ? "Waiting for an opponent…" : "Join room"}
      </button>
      {room && (
        <ul className="text-sm text-stone-300" data-testid="room-players">
          {room.players.map((p, i) => (
            <li key={i}>{p.name} {p.ready ? "· ready" : "· choosing a deck"} {p.connected ? "" : "· disconnected"}</li>
          ))}
        </ul>
      )}
      {status === "reconnecting" && <p className="text-amber-300 text-sm">Reconnecting…</p>}
      {error && (
        <div role="alert" className="text-red-400 text-sm space-y-1" data-testid="lobby-error">
          <div>{error.message}</div>
          {error.problems?.map((p, i) => <div key={i}>{p.message}{p.cards ? `: ${p.cards.join(", ")}` : ""}</div>)}
        </div>
      )}
    </div>
  );
}
