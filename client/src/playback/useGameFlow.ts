import { useCallback, useMemo, useRef, useState } from "react";

import { assets } from "../assets/AssetManager";
import type { GameEvent, GameState, Legal, UpdateMsg } from "../net/protocol";
import { EventPlayer, type PlayerCallbacks } from "./EventPlayer";
import { type FxStore, type Ghost, fx as defaultFx } from "./fx";

export interface Display { state: GameState; legal: Legal }

/** Pure helper (tested): minions on the old board that are gone from the new one. */
export function findGhosts(prev: GameState | null, next: GameState): Ghost[] {
  if (!prev) return [];
  const out: Ghost[] = [];
  for (const side of ["me", "opponent"] as const) {
    const alive = new Set(next[side].board.map((m) => m.entity_id));
    for (const m of prev[side].board) if (!alive.has(m.entity_id)) out.push({ minion: m, side });
  }
  return out;
}

const el = (id: number | undefined) =>
  id === undefined ? null : document.querySelector<HTMLElement>(`[data-entity="${id}"]`);

function lunge(attacker: HTMLElement | null, target: HTMLElement | null) {
  if (!attacker || !target || typeof attacker.animate !== "function") return;
  const a = attacker.getBoundingClientRect();
  const t = target.getBoundingClientRect();
  const dx = t.left + t.width / 2 - (a.left + a.width / 2);
  const dy = t.top + t.height / 2 - (a.top + a.height / 2);
  attacker.animate(
    [
      { transform: "translate(0,0) scale(1)", zIndex: 30 },
      { transform: `translate(${dx * 0.85}px, ${dy * 0.85}px) scale(1.12)`, offset: 0.45, zIndex: 30 },
      { transform: "translate(0,0) scale(1)", zIndex: 30 },
    ],
    { duration: 400, easing: "cubic-bezier(.3,.7,.4,1)" },
  );
}

export function makeCallbacks(
  fx: FxStore,
  getPrev: () => GameState | null,
  show: (d: Display) => void,
  setBusy: (b: boolean) => void,
  audio: Pick<typeof assets, "playVoice"> = assets,
): PlayerCallbacks {
  return {
    begin(update: UpdateMsg) {
      fx.set({ ghosts: findGhosts(getPrev(), update.state), summoned: new Set(), dying: new Set() });
      show({ state: update.state, legal: update.legal });
    },
    step(ev: GameEvent, update: UpdateMsg) {
      const me = update.state.me.entity_id;
      switch (ev.type) {
        case "ATTACK":
          lunge(el(ev.source_id), el(ev.target_id));
          void audio.playVoice(ev.card_id, "Attack");
          break;
        case "DAMAGE_DEALT":
          if (ev.target_id !== undefined && ev.amount) {
            fx.addFloater(ev.target_id, `-${ev.amount}`, "damage");
            if (ev.amount >= 5) {
              fx.set({ shake: true });
              setTimeout(() => fx.set({ shake: false }), 150);
            }
          }
          break;
        case "HEALED":
          if (ev.target_id !== undefined && ev.amount) fx.addFloater(ev.target_id, `+${ev.amount}`, "heal");
          break;
        case "MINION_SUMMONED":
          if (ev.entity_id !== undefined) fx.addTo("summoned", ev.entity_id);
          break;
        case "CARD_PLAYED":
          if (ev.card_id) fx.set({ flash: { cardId: ev.card_id, mine: ev.owner_id === me } });
          void audio.playVoice(ev.card_id, "Play");
          break;
        case "DEATH":
          if (ev.entity_id !== undefined) {
            fx.addTo("dying", ev.entity_id);
            const id = ev.entity_id;
            setTimeout(() => fx.removeGhost(id), 330);
          }
          void audio.playVoice(ev.card_id, "Death");
          break;
        case "TURN_START":
          fx.set({ banner: ev.entity_id === me ? "Your turn" : "Opponent's turn" });
          break;
        case "GAME_OVER":
          fx.set({ banner: "Game over" });
          break;
      }
    },
    settle() {
      fx.set({ ghosts: [], summoned: new Set(), dying: new Set(), flash: null, banner: null });
    },
    busy: setBusy,
  };
}

/** Owns the EventPlayer and the state the UI renders. */
export function useGameFlow(fx: FxStore = defaultFx) {
  const [display, setDisplay] = useState<Display | null>(null);
  const [busy, setBusy] = useState(false);
  const prev = useRef<GameState | null>(null);

  const player = useMemo(() => {
    const show = (d: Display) => { prev.current = d.state; setDisplay(d); };
    return new EventPlayer(makeCallbacks(fx, () => prev.current, show, setBusy));
  }, [fx]);

  const onUpdate = useCallback((u: UpdateMsg) => player.enqueue(u), [player]);
  const onSnapshot = useCallback((state: GameState, legal: Legal) => {
    player.reset();
    fx.clear();
    prev.current = state;
    setDisplay({ state, legal });
  }, [player, fx]);
  const skip = useCallback(() => player.fastForward(), [player]);
  const reset = useCallback(() => { player.reset(); fx.clear(); prev.current = null; setDisplay(null); }, [player, fx]);

  return { display, busy, handlers: { onUpdate, onSnapshot }, skip, reset };
}
