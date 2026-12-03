import { describe, expect, it } from "vitest";

import { EventPlayer, STEP_MS } from "./EventPlayer";
import type { GameEvent, UpdateMsg } from "../net/protocol";

const ev = (seq: number, type: GameEvent["type"]): GameEvent => ({ seq, type, depth: 0 });
const upd = (seq: number, types: GameEvent["type"][]): UpdateMsg => ({
  type: "update", seq, events: types.map((t, i) => ev(i, t)),
  state: { turn: seq } as never, legal: {} as never,
});

function harness(opts: { backlogLimit?: number } = {}) {
  const log: string[] = [];
  const sleeps: number[] = [];
  let release: (() => void) | null = null;
  const player = new EventPlayer({
    begin: (u) => log.push(`begin:${u.seq}`),
    step: (e, u) => log.push(`step:${u.seq}:${e.type}`),
    settle: (u) => log.push(`settle:${u.seq}`),
    busy: (b) => log.push(`busy:${b}`),
  }, {
    ...opts,
    sleep: (ms) => { sleeps.push(ms); return new Promise<void>((r) => { release = r; }); },
  });
  const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  const next = async () => { release?.(); release = null; await tick(); };
  return { player, log, sleeps, tick, next };
}

describe("EventPlayer", () => {
  it("steps through events in order, then settles", async () => {
    const h = harness();
    h.player.enqueue(upd(1, ["ATTACK", "DAMAGE_DEALT", "DEATH"]));
    await h.tick();
    expect(h.log).toEqual(["busy:true", "begin:1", "step:1:ATTACK"]);
    await h.next();
    await h.next();
    await h.next();
    expect(h.log).toEqual([
      "busy:true", "begin:1", "step:1:ATTACK", "step:1:DAMAGE_DEALT", "step:1:DEATH",
      "settle:1", "busy:false",
    ]);
    expect(h.sleeps).toEqual([STEP_MS.ATTACK, STEP_MS.DAMAGE_DEALT, STEP_MS.DEATH]);
    expect(h.player.isBusy).toBe(false);
  });

  it("all step durations are 250-400ms", () => {
    for (const ms of Object.values(STEP_MS)) {
      expect(ms).toBeGreaterThanOrEqual(250);
      expect(ms).toBeLessThanOrEqual(400);
    }
  });

  it("plays queued updates one after another", async () => {
    const h = harness();
    h.player.enqueue(upd(1, ["CARD_DRAWN"]));
    h.player.enqueue(upd(2, ["TURN_END"]));
    await h.tick();
    await h.next();
    await h.next();
    expect(h.log.filter((l) => l.startsWith("settle"))).toEqual(["settle:1", "settle:2"]);
    expect(h.log.indexOf("settle:1")).toBeLessThan(h.log.indexOf("begin:2"));
  });

  it("fast-forward skips steps but still settles every update", async () => {
    const h = harness();
    h.player.enqueue(upd(1, ["ATTACK", "DEATH"]));
    await h.tick();
    h.player.fastForward();
    await h.tick();
    expect(h.log).toContain("settle:1");
    expect(h.log).not.toContain("step:1:DEATH");
    expect(h.log.at(-1)).toBe("busy:false");
  });

  it("a large backlog fast-forwards automatically and keeps the final state", async () => {
    const h = harness({ backlogLimit: 2 });
    for (let i = 1; i <= 4; i++) h.player.enqueue(upd(i, ["ATTACK"]));
    await h.tick();
    await h.tick();
    expect(h.log.filter((l) => l.startsWith("settle"))).toEqual(
      ["settle:1", "settle:2", "settle:3", "settle:4"]);
  });

  it("reset drops queued updates and unlocks input", async () => {
    const h = harness();
    h.player.enqueue(upd(1, ["ATTACK", "DEATH"]));
    h.player.enqueue(upd(2, ["ATTACK"]));
    await h.tick();
    h.player.reset();
    await h.tick();
    expect(h.log).not.toContain("settle:1");
    expect(h.log).not.toContain("begin:2");
    expect(h.log.at(-1)).toBe("busy:false");
    expect(h.player.isBusy).toBe(false);
  });
});
