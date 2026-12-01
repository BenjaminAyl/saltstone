import { useEffect, useMemo, useRef, useState } from "react";

import { Board, type Highlight } from "./Board";
import { Card, handCardView } from "./Card";
import { FxLayer } from "./FxLayer";
import { Hand } from "./Hand";
import { TargetingArrow } from "./TargetingArrow";
import type { ClientAction, GameState, HandCard, Legal, LegalPlay } from "../net/protocol";
import { useFx } from "../playback/fx";

type Pending =
  | { kind: "play"; cardId: number; targets: number[]; position?: number; choice?: number }
  | { kind: "attack"; attackerId: number; targets: number[] }
  | { kind: "power"; targets: number[] }
  | { kind: "choose"; cardId: number; choices: { index: number; targets: number[] }[]; position?: number };

interface Props {
  state: GameState;
  legal: Legal;
  busy: boolean;
  send: (a: ClientAction) => void;
  error: { code: string; message: string } | null;
  clearError: () => void;
}

interface Arrow { from: { x: number; y: number }; to: { x: number; y: number }; valid: boolean }

const entityAt = (x: number, y: number, valid: Set<number>): number | undefined => {
  for (const el of document.elementsFromPoint(x, y)) {
    const id = Number((el.closest("[data-entity]") as HTMLElement | null)?.dataset.entity);
    if (valid.has(id)) return id;
  }
  return undefined;
};

/** Where a minion goes when it is not dropped at a spot: the right end of the board. */
const defaultPosition = (entry: LegalPlay): number | undefined => entry.positions?.at(-1);

/** Board slot for a drop at screen-x: how many of my minions sit left of it. */
export function slotFromX(x: number, centers: number[], positions: number[]): number {
  const idx = centers.filter((c) => c < x).length;
  return positions.includes(idx) ? idx : positions[positions.length - 1] ?? 0;
}

export function GameView({ state, legal, busy, send, error, clearError }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [swap, setSwap] = useState<Set<number>>(new Set());
  const [arrow, setArrow] = useState<Arrow | null>(null);
  const [dragTargets, setDragTargets] = useState<Set<number>>(new Set());
  const suppressClick = useRef(false);
  const fx = useFx();
  const myTurn = state.phase === "playing" && state.current_seat === state.me.seat && !busy;

  // A new server state invalidates any half-finished selection.
  useEffect(() => setPending(null), [state.turn, state.me.hand?.length, state.me.mana, state.phase]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPending(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const playById = useMemo(() => new Map(legal.play.map((p) => [p.card_id, p])), [legal]);
  const attackById = useMemo(() => new Map(legal.attack.map((a) => [a.attacker_id, a])), [legal]);

  const targetSet = new Set<number>([
    ...(pending && pending.kind !== "choose" ? pending.targets : []),
    ...dragTargets,
  ]);

  const highlightOf = (id: number): Highlight => {
    if (targetSet.has(id)) return "target";
    if (pending?.kind === "attack" && pending.attackerId === id) return "selected";
    if (!pending && dragTargets.size === 0 && myTurn && attackById.has(id)) return "attacker";
    return null;
  };

  const sendPlay = (cardId: number, extra: { target_id?: number; position?: number; choice?: number }) => {
    send({ type: "play_card", card_id: cardId, ...extra });
    setPending(null);
  };

  /** Press-drag-release arrow. A short press falls through to the click flow. */
  const beginArrow = (e: React.PointerEvent<HTMLElement>, targets: number[], onDrop: (id: number) => void) => {
    if (!myTurn || targets.length === 0 || e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const from = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const start = { x: e.clientX, y: e.clientY };
    const valid = new Set(targets);
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 10) {
        moved = true;
        setDragTargets(valid);
        setPending(null);
      }
      if (moved) {
        setArrow({ from, to: { x: ev.clientX, y: ev.clientY },
                   valid: entityAt(ev.clientX, ev.clientY, valid) !== undefined });
      }
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setArrow(null);
      setDragTargets(new Set());
      if (!moved) return;
      suppressClick.current = true;
      setTimeout(() => { suppressClick.current = false; }, 0);
      const id = entityAt(ev.clientX, ev.clientY, valid);
      if (id !== undefined) onDrop(id);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // ---- hand -----------------------------------------------------------
  const onCard = (c: HandCard) => {
    if (suppressClick.current) return;
    const entry = playById.get(c.entity_id);
    if (!myTurn || !entry) return;
    const position = defaultPosition(entry);
    if (entry.choices) setPending({ kind: "choose", cardId: c.entity_id, choices: entry.choices, position });
    else if (entry.targets.length > 0) setPending({ kind: "play", cardId: c.entity_id, targets: entry.targets, position });
    else sendPlay(c.entity_id, { position });
  };

  const onCardTargetPress = (c: HandCard, e: React.PointerEvent<HTMLElement>) => {
    const entry = playById.get(c.entity_id);
    if (!entry || entry.choices) return; // Choose One goes through the click flow
    const position = defaultPosition(entry);
    beginArrow(e, entry.targets, (id) => sendPlay(c.entity_id, { target_id: id, position }));
  };

  const onDropPlay = (c: HandCard, point: { x: number; y: number }) => {
    const entry = playById.get(c.entity_id);
    if (!myTurn || !entry) return;
    let position: number | undefined;
    if (entry.positions) {
      const centers = [...document.querySelectorAll<HTMLElement>('[data-testid="my-board"] [data-entity]')]
        .map((n) => { const r = n.getBoundingClientRect(); return r.left + r.width / 2; })
        .sort((a, b) => a - b);
      position = slotFromX(point.x, centers, entry.positions);
    }
    sendPlay(c.entity_id, { position });
  };

  // ---- board ------------------------------------------------------------
  const onEntity = (id: number) => {
    if (suppressClick.current || !myTurn) return;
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

  const onEntityPress = (id: number, e: React.PointerEvent<HTMLElement>) => {
    const a = attackById.get(id);
    if (!a || pending) return;
    beginArrow(e, a.targets, (target) => send({ type: "attack", attacker_id: id, target_id: target }));
  };

  const onPower = () => {
    if (!myTurn || !legal.hero_power) return;
    if (legal.hero_power.targets.length) setPending({ kind: "power", targets: legal.hero_power.targets });
    else send({ type: "hero_power" });
  };

  const hand = state.me.hand ?? [];
  const selectedCard = pending && "cardId" in pending ? pending.cardId : null;
  const power = state.me.hero.power;
  const turnText = state.phase === "mulligan" ? "Mulligan" : state.current_seat === state.me.seat ? "Your turn" : "Opponent's turn";

  return (
    <div className="max-w-6xl mx-auto p-4 flex flex-col gap-3" data-testid="game" data-busy={busy}>
      <div className="flex justify-between text-sm text-stone-400">
        <span data-testid="turn-banner">Turn {state.turn} · {turnText}</span>
        {pending && pending.kind !== "choose" && <span className="text-amber-300">Choose a target (Esc to cancel)</span>}
        {busy && <span className="text-stone-500">Space to skip animations</span>}
      </div>

      <Board me={state.me} opponent={state.opponent} ghosts={fx.ghosts} summoned={fx.summoned} dying={fx.dying}
        shake={fx.shake} highlightOf={highlightOf} onEntityClick={onEntity} onEntityPress={onEntityPress} />

      <div className="flex items-end justify-between">
        <button data-testid="hero-power" onClick={onPower} disabled={!myTurn || !legal.hero_power}
          className="px-3 py-2 rounded bg-indigo-700 disabled:opacity-40 text-sm">
          Hero power{power ? ` (${power.cost})` : ""}{power?.used ? " · used" : ""}
        </button>
        <Hand cards={hand} playable={playById} selectedId={selectedCard} disabled={!myTurn}
          onCardClick={onCard} onDropPlay={onDropPlay} onTargetPress={onCardTargetPress} />
        <button data-testid="end-turn" onClick={() => send({ type: "end_turn" })} disabled={!myTurn || !legal.end_turn}
          className="px-4 py-3 rounded bg-emerald-600 disabled:opacity-40 font-semibold">
          End turn
        </button>
      </div>

      {arrow && <TargetingArrow from={arrow.from} to={arrow.to} valid={arrow.valid} />}
      <FxLayer />

      {error && (
        <div role="alert" data-testid="error-toast" onClick={clearError}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-red-700 px-4 py-2 rounded shadow cursor-pointer z-50">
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
                card={handCardView(c)}
                highlight={swap.has(c.entity_id) ? "target" : null}
                onClick={() => setSwap((s) => { const n = new Set(s); if (n.has(c.entity_id)) n.delete(c.entity_id); else n.add(c.entity_id); return n; })} />
            ))}
          </div>
          <button data-testid="confirm-mulligan" className="mt-4 px-4 py-2 rounded bg-emerald-600"
            onClick={() => { send({ type: "mulligan", replace_ids: [...swap] }); setSwap(new Set()); }}>
            Confirm ({swap.size} replaced)
          </button>
        </Overlay>
      )}
      {state.phase === "mulligan" && !legal.mulligan && <Overlay title="Waiting for your opponent to mulligan…" />}

      {state.phase === "finished" && !busy && (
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
