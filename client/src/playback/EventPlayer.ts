import type { GameEvent, GameEventType, UpdateMsg } from "../net/protocol";

/** Per-step durations (ms), all within the 250-400 ms feel the design calls for. */
export const STEP_MS: Record<GameEventType, number> = {
  TURN_START: 400, TURN_END: 250, CARD_DRAWN: 250, CARD_PLAYED: 400,
  MINION_SUMMONED: 350, WEAPON_EQUIPPED: 350, ATTACK: 400, HERO_POWER: 350,
  DAMAGE_DEALT: 300, HEALED: 300, BUFFED: 250, SILENCED: 300,
  SECRET_TRIGGERED: 400, DEATH: 350, FATIGUE: 300, GAME_OVER: 400,
};

export interface PlayerCallbacks {
  /** An update starts: apply its final state (structure) and set up ghosts. */
  begin(update: UpdateMsg): void;
  /** Visualise one event (animation, floating number, sound). */
  step(event: GameEvent, update: UpdateMsg): void;
  /** All events of the update played (or skipped): settle the display. */
  settle(update: UpdateMsg): void;
  /** Busy flag changed. */
  busy(isBusy: boolean): void;
}

export interface PlayerOptions {
  sleep?: (ms: number) => Promise<void>;
  /** Fast-forward when this many updates are already waiting. */
  backlogLimit?: number;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Plays updates one at a time, stepping through their events with a pause per
 * step. The server's final state is authoritative: animation can be skipped at
 * any time (fast-forward) without changing the outcome.
 */
export class EventPlayer {
  private queue: UpdateMsg[] = [];
  private running = false;
  private skip = false;
  private generation = 0;
  private sleep: (ms: number) => Promise<void>;
  private backlogLimit: number;
  private wake: (() => void) | null = null;

  constructor(private cb: PlayerCallbacks, opts: PlayerOptions = {}) {
    this.sleep = opts.sleep ?? realSleep;
    this.backlogLimit = opts.backlogLimit ?? 2;
  }

  get isBusy(): boolean {
    return this.running || this.queue.length > 0;
  }

  enqueue(update: UpdateMsg): void {
    this.queue.push(update);
    if (this.queue.length > this.backlogLimit) this.fastForward();
    if (!this.running) void this.run();
  }

  /** Skip animations for what is playing and queued; final states still apply. */
  fastForward(): void {
    this.skip = true;
    this.wake?.();
  }

  /** Drop everything (a snapshot is about to replace the state). */
  reset(): void {
    this.generation++;
    this.queue = [];
    this.skip = false;
    this.wake?.();
    if (this.running) {
      this.running = false;
      this.cb.busy(false);
    }
  }

  private async pause(ms: number): Promise<void> {
    if (this.skip) return;
    await Promise.race([this.sleep(ms), new Promise<void>((r) => (this.wake = r))]);
    this.wake = null;
  }

  private async run(): Promise<void> {
    const gen = this.generation;
    this.running = true;
    this.cb.busy(true);
    while (this.queue.length > 0 && gen === this.generation) {
      const update = this.queue.shift()!;
      this.cb.begin(update);
      for (const ev of update.events) {
        if (gen !== this.generation) return;
        if (this.skip) continue;
        this.cb.step(ev, update);
        await this.pause(STEP_MS[ev.type] ?? 300);
      }
      if (gen !== this.generation) return;
      this.cb.settle(update);
      if (this.queue.length === 0) this.skip = false;
    }
    if (gen === this.generation) {
      this.running = false;
      this.skip = false;
      this.cb.busy(false);
    }
  }
}
