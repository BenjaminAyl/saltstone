import { describe, expect, it, vi } from "vitest";

import { FxStore } from "./fx";
import { findGhosts, makeCallbacks } from "./useGameFlow";
import type { GameEvent, GameState, MinionState, UpdateMsg } from "../net/protocol";

const minion = (id: number): MinionState => ({
  entity_id: id, card_id: "X", position: 0, cost: 1, atk: 1, health: 1, max_health: 1, damaged: false,
  taunt: false, divine_shield: false, charge: false, windfury: false, stealth: false, frozen: false,
  silenced: false, poisonous: false, can_attack: false,
});
const state = (mine: number[], theirs: number[]): GameState => ({
  me: { entity_id: 1, board: mine.map(minion) }, opponent: { entity_id: 2, board: theirs.map(minion) },
} as unknown as GameState);
const upd = (events: Partial<GameEvent>[], st = state([], [])): UpdateMsg =>
  ({ type: "update", seq: 1, events: events as GameEvent[], state: st, legal: {} as never });

describe("findGhosts", () => {
  it("returns minions that disappeared, per side", () => {
    const g = findGhosts(state([10, 11], [20]), state([10], []));
    expect(g.map((x) => [x.side, x.minion.entity_id])).toEqual([["me", 11], ["opponent", 20]]);
    expect(findGhosts(null, state([1], []))).toEqual([]);
  });
});

describe("step handler", () => {
  function setup() {
    const fx = new FxStore();
    const audio = { playVoice: vi.fn(async () => undefined) };
    const shown: unknown[] = [];
    const cb = makeCallbacks(fx, () => state([10], [20]), (d) => shown.push(d), () => undefined, audio);
    return { fx, audio, shown, cb };
  }

  it("begin applies the final state and keeps dead minions as ghosts", () => {
    const { fx, cb, shown } = setup();
    cb.begin(upd([], state([], [])));
    expect(shown).toHaveLength(1);
    expect(fx.state.ghosts.map((g) => g.minion.entity_id)).toEqual([10, 20]);
  });

  it("damage of 5+ shakes the board for 150ms", () => {
    vi.useFakeTimers();
    const { fx, cb } = setup();
    const u = upd([]);
    cb.step({ seq: 0, type: "DAMAGE_DEALT", depth: 0, target_id: 5, amount: 4 }, u);
    expect(fx.state.shake).toBe(false);
    cb.step({ seq: 1, type: "DAMAGE_DEALT", depth: 0, target_id: 5, amount: 6 }, u);
    expect(fx.state.shake).toBe(true);
    expect(fx.state.floaters.map((f) => f.text)).toEqual(["-4", "-6"]);
    vi.advanceTimersByTime(150);
    expect(fx.state.shake).toBe(false);
    vi.useRealTimers();
  });

  it("plays voice lines for CARD_PLAYED, ATTACK and DEATH", () => {
    const { audio, cb } = setup();
    const u = upd([]);
    cb.step({ seq: 0, type: "CARD_PLAYED", depth: 0, card_id: "A" }, u);
    cb.step({ seq: 1, type: "ATTACK", depth: 0, card_id: "B" }, u);
    cb.step({ seq: 2, type: "DEATH", depth: 0, card_id: "C", entity_id: 20 }, u);
    expect(audio.playVoice.mock.calls).toEqual([["A", "Play"], ["B", "Attack"], ["C", "Death"]]);
  });

  it("settle clears every transient effect", () => {
    const { fx, cb } = setup();
    fx.set({ flash: { cardId: "A", mine: true }, banner: "x" });
    cb.settle(upd([]));
    expect(fx.state.flash).toBeNull();
    expect(fx.state.banner).toBeNull();
    expect(fx.state.ghosts).toEqual([]);
  });
});
