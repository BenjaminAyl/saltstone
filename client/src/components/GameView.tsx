import { useEffect, useMemo, useState } from "react";

import { Board, type Highlight } from "./Board";
import { Hand } from "./Hand";
import { Card } from "./Card";
import type { ClientAction, GameState, HandCard, Legal } from "../net/protocol";

type Pending =
  | { kind: "play"; cardId: number; targets: number[]; position?: number; choice?: number }
  | { kind: "attack"; attackerId: number; targets: number[] }
  | { kind: "power"; targets: number[] }
  | { kind: "choose"; cardId: number; choices: { index: number; targets: number[] }[]; position?: number };

interface Props {
  state: GameState;
  legal: Legal;
  send: (a: ClientAction) => void;
  error: { code: string; message: string } | null;
  clearError: () => void;
}

export function GameView({ state, legal, send, error, clearError }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [swap, setSwap] = useState<Set<number>>(new Set());
  const myTurn = state.phase === "playing" && state.current_seat === state.me.seat;

  // A new server state invalidates any half-finished selection.
  useEffect(() => setPending(null), [state.turn, state.me.hand?.length, state.me.mana, state.phase]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPending(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const playById = useMemo(() => new Map(legal.play.map((p) => [p.card_id, p])), [legal]);
  const attackById = useMemo(() => new Map(legal.attack.map((a) => [a.attacker_id, a])), [legal]);

  const targetSet = new Set<number>(
    pending && pending.kind !== "choose" ? pending.targets : [],
  );

  const highlightOf = (id: number): Highlight => {
    if (targetSet.has(id)) return "target";
    if (pending?.kind === "attack" && pending.attackerId === id) return "selected";
    if (!pending && myTurn && attackById.has(id)) return "attacker";
    return null;
  };

  const sendPlay = (cardId: number, extra: { target_id?: number; position?: number; choice?: number }) => {
    send({ type: "play_card", card_id: cardId, ...extra });
    setPending(null);
  };

  const onCard = (c: HandCard) => {
    const entry = playById.get(c.entity_id);
    if (!myTurn || !entry) return;
    const position = entry.positions ? entry.positions[entry.positions.length - 1] : undefined;
    if (entry.choices) {
      setPending({ kind: "choose", cardId: c.entity_id, choices: entry.choices, position });
    } else if (entry.targets.length > 0) {
      setPending({ kind: "play", cardId: c.entity_id, targets: entry.targets, position });
    } else {
      sendPlay(c.entity_id, { position });
    }
  };

  const onEntity = (id: number) => {
    if (!myTurn) return;
    if (pending && pending.kind !== "choose") {
      if (!targetSet.has(id)) return setPending(null);
      if (pending.kind === "play") sendPlay(pending.cardId, { target_id: id, position: pending.position, choice: pending.choice });
      if (pending.kind === "attack") { send({ type: "attack", attacker_id: pending.attackerId, target_id: id }); setPending(null); }
      if (pending.kind === "power") { send({ type: "hero_power", target_id: id }); setPending(null); }
      return;
    }
    const a = attackById.get(id);
    if (a) setPending({ kind: "attack", attackerId: id, targets: a.targets });
  };

  const onPower = () => {
    if (!myTurn || !legal.hero_power) return;
    if (legal.hero_power.targets.length) setPending({ kind: "power", targets: legal.hero_power.targets });
    else send({ type: "hero_power" });
  };

  const hand = state.me.hand ?? [];
  const selectedCard = pending && "cardId" in pending ? pending.cardId : null;
  const power = state.me.hero.power;

  return (
    <div className="max-w-6xl mx-auto p-4 flex flex-col gap-3" data-testid="game">
      <div className="flex justify-between text-sm text-stone-400">
        <span data-testid="turn-banner">
          Turn {state.turn} · {state.phase === "mulligan" ? "Mulligan" : myTurn ? "Your turn" : "Opponent's turn"}
        </span>
        {pending && <span className="text-amber-300">Choose a target (Esc to cancel)</span>}
      </div>

      <Board me={state.me} opponent={state.opponent} highlightOf={highlightOf} onEntityClick={onEntity} />

      <div className="flex items-end justify-between">
        <button data-testid="hero-power" onClick={onPower} disabled={!legal.hero_power}
          className="px-3 py-2 rounded bg-indigo-700 disabled:opacity-40 text-sm">
          Hero power{power ? ` (${power.cost})` : ""}{power?.used ? " · used" : ""}
        </button>
        <Hand cards={hand} playableIds={new Set(legal.play.map((p) => p.card_id))}
          selectedId={selectedCard} onCardClick={onCard} />
        <button data-testid="end-turn" onClick={() => send({ type: "end_turn" })} disabled={!legal.end_turn}
          className="px-4 py-3 rounded bg-emerald-600 disabled:opacity-40 font-semibold">
          End turn
        </button>
      </div>

      {error && (
        <div role="alert" data-testid="error-toast" onClick={clearError}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-red-700 px-4 py-2 rounded shadow cursor-pointer">
          {error.message}
        </div>
      )}

      {pending?.kind === "choose" && (
        <Overlay title="Choose one">
          <div className="flex gap-3">
            {pending.choices.map((c) => (
              <button key={c.index} className="px-4 py-3 rounded bg-stone-700 hover:bg-stone-600"
                onClick={() => c.targets.length
                  ? setPending({ kind: "play", cardId: pending.cardId, targets: c.targets, position: pending.position, choice: c.index })
                  : sendPlay(pending.cardId, { position: pending.position, choice: c.index })}>
                Option {c.index + 1}
              </button>
            ))}
          </div>
        </Overlay>
      )}

      {legal.mulligan && (
        <Overlay title="Mulligan: click cards to replace">
          <div className="flex gap-3">
            {hand.filter((c) => legal.mulligan!.card_ids.includes(c.entity_id)).map((c) => (
              <Card key={c.entity_id} size="mulligan"
                card={{ entityId: c.entity_id, cardId: c.card_id, cost: c.cost, atk: c.atk, health: c.health, type: c.type }}
                highlight={swap.has(c.entity_id) ? "target" : null}
                onClick={() => setSwap((s) => { const n = new Set(s); n.has(c.entity_id) ? n.delete(c.entity_id) : n.add(c.entity_id); return n; })} />
            ))}
          </div>
          <button data-testid="confirm-mulligan" className="mt-4 px-4 py-2 rounded bg-emerald-600"
            onClick={() => { send({ type: "mulligan", replace_ids: [...swap] }); setSwap(new Set()); }}>
            Confirm ({swap.size} replaced)
          </button>
        </Overlay>
      )}
      {state.phase === "mulligan" && !legal.mulligan && (
        <Overlay title="Waiting for your opponent to mulligan…" />
      )}

      {state.phase === "finished" && (
        <Overlay title={state.winner_seat === state.me.seat ? "Victory!" : state.winner_seat === null ? "Draw" : "Defeat"} />
      )}
    </div>
  );
}

function Overlay({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-black/70 grid place-items-center z-40" data-testid="overlay">
      <div className="bg-stone-900 border border-stone-600 rounded-xl p-6 flex flex-col items-center">
        <h2 className="text-xl font-semibold mb-4">{title}</h2>
        {children}
      </div>
    </div>
  );
}
