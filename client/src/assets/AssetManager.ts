import { AUDIO_TYPES, type AudioType, FRAME_PREFIX, SaltDB, keys } from "./db";
import { type ImportReport, type PackManifest, importPack } from "./packImport";
import { type CardFace, type HsCard, SunwellRenderer, faceSignature } from "./sunwellRenderer";

const COMPOSITE_LIMIT = 300;

/** Duck-typed so it also holds across realms (e.g. IndexedDB shims in tests). */
function isBlob(v: unknown): v is Blob {
  return (
    typeof v === "object" && v !== null &&
    typeof (v as Blob).size === "number" && typeof (v as Blob).type === "string"
  );
}

/**
 * Two-tier asset cache.
 * Tier 1 (persistent): IndexedDB via Dexie, see db.ts.
 * Tier 2 (hot, in memory): object URLs, composited cards, decoded audio.
 * Every lookup resolves to a value or null; the game never throws on a missing asset.
 */
export class AssetManager {
  readonly db: SaltDB;
  private cardMap = new Map<string, HsCard>();
  private _manifest: PackManifest | null = null;
  private listeners = new Set<() => void>();

  // Tier 2
  private objectUrls = new Map<string, string>();
  private composites = new Map<string, string | null>();
  private pending = new Map<string, Promise<string | null>>();
  private audioBuffers = new Map<string, AudioBuffer | null>();
  private audioCtx: AudioContext | null = null;
  private renderer = new SunwellRenderer(this);

  volume = 0.8;
  muted = false;

  constructor(db: SaltDB = new SaltDB()) {
    this.db = db;
  }

  // -- lifecycle ----------------------------------------------------
  async init(): Promise<void> {
    const manifest = await this.db.files.get(keys.manifest);
    this._manifest = (manifest?.value as PackManifest | undefined) ?? null;
    this.cardMap.clear();
    if (this._manifest) {
      const cards = (await this.db.files.get(keys.cards))?.value as HsCard[] | undefined;
      for (const c of cards ?? []) this.cardMap.set(c.id, c);
    }
    this.emit();
  }

  get manifest(): PackManifest | null {
    return this._manifest;
  }
  get hasPack(): boolean {
    return this._manifest !== null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  async importPack(file: Blob, onProgress?: (d: number, t: number) => void): Promise<ImportReport> {
    this.resetMemory();
    const report = await importPack(file, this.db, onProgress);
    await this.init();
    return report;
  }

  async clear(): Promise<void> {
    this.resetMemory();
    await this.db.files.clear();
    this._manifest = null;
    this.cardMap.clear();
    this.emit();
  }

  private resetMemory(): void {
    this.objectUrls.forEach((u) => URL.revokeObjectURL(u));
    this.objectUrls.clear();
    this.composites.forEach((u) => u && URL.revokeObjectURL(u));
    this.composites.clear();
    this.pending.clear();
    this.audioBuffers.clear();
    this.renderer.reset();
  }

  // -- metadata -----------------------------------------------------
  cardMeta(cardId: string): HsCard | undefined {
    return this.cardMap.get(cardId);
  }
  allCards(): HsCard[] {
    return [...this.cardMap.values()];
  }

  // -- tier 2: object URLs -----------------------------------------
  private async blobUrl(key: string): Promise<string | null> {
    const hit = this.objectUrls.get(key);
    if (hit) return hit;
    const row = await this.db.files.get(key);
    if (!isBlob(row?.value)) return null;
    const url = URL.createObjectURL(row.value);
    this.objectUrls.set(key, url);
    return url;
  }

  artUrl(cardId: string): Promise<string | null> {
    return this.blobUrl(keys.art(cardId));
  }
  frameUrl(file: string): Promise<string | null> {
    return this.blobUrl(keys.frame(file));
  }
  async listFrames(): Promise<string[]> {
    const all = await this.db.files.where("key").startsWith(FRAME_PREFIX).primaryKeys();
    return all.map((k) => k.slice(FRAME_PREFIX.length));
  }

  // -- tier 2: composited cards ------------------------------------
  /** The cached image for a face: a URL, null (known unavailable), or undefined (not rendered yet). */
  peekCardImage(face: CardFace): string | null | undefined {
    return this.composites.get(faceSignature(face));
  }

  /** Rendered card image for a given face, cached by state signature. */
  cardImage(face: CardFace): Promise<string | null> {
    const sig = faceSignature(face);
    if (this.composites.has(sig)) {
      const v = this.composites.get(sig) ?? null;
      this.composites.delete(sig); // refresh LRU order
      this.composites.set(sig, v);
      return Promise.resolve(v);
    }
    const inflight = this.pending.get(sig);
    if (inflight) return inflight;
    const meta = this.cardMap.get(face.cardId);
    if (!meta || !this.hasPack) return Promise.resolve(null);
    const job = this.artUrl(face.cardId)
      .then((art) => this.renderer.render(meta, face, art))
      .catch(() => null)
      .then((url) => {
        this.composites.set(sig, url);
        while (this.composites.size > COMPOSITE_LIMIT) {
          const oldest = this.composites.keys().next().value as string;
          const evicted = this.composites.get(oldest);
          if (evicted) URL.revokeObjectURL(evicted);
          this.composites.delete(oldest);
        }
        this.pending.delete(sig);
        return url;
      });
    this.pending.set(sig, job);
    return job;
  }

  get compositeCacheSize(): number {
    return this.composites.size;
  }

  // -- tier 2: audio ------------------------------------------------
  private ctx(): AudioContext | null {
    if (this.audioCtx) return this.audioCtx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.audioCtx = new Ctor();
    return this.audioCtx;
  }

  private async buffer(cardId: string, type: AudioType): Promise<AudioBuffer | null> {
    const key = keys.audio(cardId, type);
    if (this.audioBuffers.has(key)) return this.audioBuffers.get(key) ?? null;
    const ctx = this.ctx();
    const row = await this.db.files.get(key);
    let buf: AudioBuffer | null = null;
    if (ctx && isBlob(row?.value)) {
      try {
        buf = await ctx.decodeAudioData(await row.value.arrayBuffer());
      } catch {
        buf = null;
      }
    }
    this.audioBuffers.set(key, buf);
    return buf;
  }

  /** Decode a card's lines ahead of time so playback has zero latency. */
  async preloadVoice(cardId: string): Promise<void> {
    await Promise.all(AUDIO_TYPES.map((t) => this.buffer(cardId, t)));
  }

  async playVoice(cardId: string | undefined, type: AudioType): Promise<void> {
    if (!cardId || this.muted) return;
    const ctx = this.ctx();
    const buf = await this.buffer(cardId, type);
    if (!ctx || !buf) return;
    if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = this.volume;
    src.buffer = buf;
    src.connect(gain).connect(ctx.destination);
    src.start();
  }
}

export const assets = new AssetManager();
