/**
 * The only module that touches `sunwell`. Everything is best-effort: any
 * failure resolves to `null` so callers fall back to the CSS text card.
 *
 * Sunwell loads frame textures by URL (`assetFolder + name + ".png"`), but our
 * textures live in IndexedDB. We give it a virtual folder and rewrite those
 * image URLs to object URLs created from the user's pack.
 */
import type { AssetManager } from "./AssetManager";

export const VIRTUAL_FOLDER = "/__saltstone_frames__/";

export interface HsCard {
  id: string;
  dbfId?: number;
  name?: string;
  text?: string;
  flavor?: string;
  type?: string;
  cardClass?: string;
  rarity?: string;
  race?: string;
  cost?: number;
  attack?: number;
  health?: number;
  durability?: number;
  mechanics?: string[];
  set?: string;
}

export interface CardFace {
  cardId: string;
  cost: number;
  atk: number;
  hp: number;
  silenced: boolean;
  damaged: boolean;
}

/** Cache key: render once, re-render only when a dynamic stat changes. */
export function faceSignature(f: CardFace): string {
  return `${f.cardId}_${f.cost}_${f.atk}_${f.hp}_${f.silenced}_${f.damaged}`;
}

/** Pure helper (unit tested): map a virtual sunwell URL to a frame filename. */
export function frameNameFromUrl(url: string): string | null {
  const i = url.indexOf(VIRTUAL_FOLDER);
  if (i < 0) return null;
  return decodeURIComponent(url.slice(i + VIRTUAL_FOLDER.length).split("?")[0]);
}

type SunwellCtor = new (opts: Record<string, unknown>) => {
  createCard(
    props: Record<string, unknown>,
    width: number,
    premium: boolean,
    target: HTMLCanvasElement,
    cb?: () => void,
  ): void;
};

export class SunwellRenderer {
  private sunwell: InstanceType<SunwellCtor> | null = null;
  private starting: Promise<boolean> | null = null;
  private frameUrls = new Map<string, string>();

  constructor(private assets: AssetManager) {}

  reset(): void {
    this.sunwell = null;
    this.starting = null;
    this.frameUrls.clear();
  }

  private async start(): Promise<boolean> {
    try {
      const names = await this.assets.listFrames();
      if (names.length === 0) return false;
      const urls = await Promise.all(names.map((n) => this.assets.frameUrl(n)));
      names.forEach((n, i) => { if (urls[i]) this.frameUrls.set(n, urls[i]!); });
      await this.loadFonts();
      this.patchImage();
      // sunwell's dependencies expect Node's Buffer to exist in the browser
      const { Buffer } = await import("buffer");
      (globalThis as { Buffer?: unknown }).Buffer ??= Buffer;
      const mod: Record<string, unknown> = await import("sunwell/dist/sunwell.web.js" as string);
      const Ctor = (mod.default ?? mod.Sunwell ?? mod) as SunwellCtor;
      this.sunwell = new Ctor({
        titleFont: "Belwe",
        bodyFont: "Franklin Gothic",
        bodyFontSize: 38,
        bodyLineHeight: 40,
        bodyFontOffset: { x: 0, y: 30 },
        assetFolder: VIRTUAL_FOLDER,
        cacheSkinAssets: true,
        premium: false,
      });
      return true;
    } catch (err) {
      console.warn("[saltstone] sunwell unavailable, using text cards", err);
      return false;
    }
  }

  private async loadFonts(): Promise<void> {
    const fonts = [...this.frameUrls].filter(([name]) => /\.(ttf|otf|woff2?)$/i.test(name));
    await Promise.all(fonts.map(async ([name, url]) => {
      try {
        const face = new FontFace(name.replace(/\.[^.]+$/, ""), `url(${url})`);
        await face.load();
        document.fonts.add(face);
      } catch {
        /* a bad font only degrades text rendering */
      }
    }));
  }

  private patchImage(): void {
    const Native = window.Image;
    if ((Native as unknown as { __saltPatched?: boolean }).__saltPatched) return;
    const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    if (!desc?.set || !desc.get) return;
    const urls = this.frameUrls;
    class FrameImage extends Native {
      constructor(w?: number, h?: number) {
        super(w, h);
        Object.defineProperty(this, "src", {
          configurable: true,
          get: () => desc!.get!.call(this),
          set: (v: string) => {
            const name = typeof v === "string" ? frameNameFromUrl(v) : null;
            desc!.set!.call(this, (name && urls.get(name)) || v);
          },
        });
      }
    }
    (FrameImage as unknown as { __saltPatched: boolean }).__saltPatched = true;
    window.Image = FrameImage as unknown as typeof Image;
  }

  /** Returns an object URL of the composited card, or null if unavailable. */
  async render(meta: HsCard, face: CardFace, artUrl: string | null): Promise<string | null> {
    this.starting ??= this.start();
    if (!(await this.starting) || !this.sunwell) return null;
    const sunwell = this.sunwell;
    return new Promise((resolve) => {
      const canvas = document.createElement("canvas");
      const timer = setTimeout(() => resolve(null), 5000);
      try {
        sunwell.createCard(
          {
            name: meta.name,
            text: face.silenced ? "" : meta.text,
            type: meta.type,
            cardClass: meta.cardClass,
            rarity: meta.rarity,
            race: meta.race,
            set: meta.set,
            cost: face.cost,
            attack: face.atk,
            health: face.hp,
            durability: meta.durability,
            texture: artUrl ?? undefined,
            healthStyle: face.damaged ? "-1" : "0",
          },
          320,
          false,
          canvas,
          () => {
            clearTimeout(timer);
            // an object URL, not a base64 data URL: no big string encoded on the main thread
            canvas.toBlob((b) => resolve(b ? URL.createObjectURL(b) : null), "image/png");
          },
        );
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  }
}
