import { useSyncExternalStore } from "react";

import type { MinionState } from "../net/protocol";

export interface Floater { id: number; entityId: number; text: string; kind: "damage" | "heal" }
export interface Ghost { minion: MinionState; side: "me" | "opponent" }

export interface FxState {
  floaters: Floater[];
  shake: boolean;
  summoned: ReadonlySet<number>;
  dying: ReadonlySet<number>;
  ghosts: Ghost[];
  flash: { cardId: string; mine: boolean } | null;
  banner: string | null;
}

const EMPTY: FxState = {
  floaters: [], shake: false, summoned: new Set(), dying: new Set(), ghosts: [], flash: null, banner: null,
};

/** Tiny external store for transient visuals; the server state stays authoritative. */
export class FxStore {
  state: FxState = EMPTY;
  private listeners = new Set<() => void>();
  private nextId = 1;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;

  set(patch: Partial<FxState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }
  clear(): void {
    this.state = EMPTY;
    this.listeners.forEach((fn) => fn());
  }
  addFloater(entityId: number, text: string, kind: Floater["kind"]): void {
    const f: Floater = { id: this.nextId++, entityId, text, kind };
    this.set({ floaters: [...this.state.floaters, f] });
    setTimeout(() => this.set({ floaters: this.state.floaters.filter((x) => x.id !== f.id) }), 1000);
  }
  addTo(key: "summoned" | "dying", id: number): void {
    this.set({ [key]: new Set([...this.state[key], id]) } as Partial<FxState>);
  }
  removeGhost(id: number): void {
    this.set({
      ghosts: this.state.ghosts.filter((g) => g.minion.entity_id !== id),
      dying: new Set([...this.state.dying].filter((x) => x !== id)),
    });
  }
}

export const fx = new FxStore();

export function useFx(store: FxStore = fx): FxState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
