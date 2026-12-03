import { forwardRef } from "react";

import type { HandCard, MinionState } from "../net/protocol";

import { assets } from "../assets/AssetManager";
import { useCardImage } from "../assets/useAssets";

export interface CardView {
  entityId: number;
  cardId: string;
  cost?: number;
  atk?: number;
  health?: number;
  maxHealth?: number;
  damaged?: boolean;
  silenced?: boolean;
  tags?: string[];
  type?: string;
}

interface Props {
  card: CardView;
  size?: "hand" | "board" | "mulligan";
  highlight?: "target" | "playable" | "selected" | "attacker" | null;
  exhausted?: boolean;
  onClick?: () => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  className?: string;
}

const SIZES = {
  hand: "w-36 h-52",
  board: "w-24 h-32",
  mulligan: "w-40 h-56",
};

export const RING = {
  target: "ring-4 ring-red-500 cursor-crosshair",
  playable: "ring-4 ring-emerald-400 cursor-pointer",
  selected: "ring-4 ring-amber-300",
  attacker: "ring-4 ring-emerald-400 cursor-pointer",
} as const;

/** One card, everywhere. Uses the composited image when available, else a CSS card. */
export const Card = forwardRef<HTMLDivElement, Props>(function Card(
  { card, size = "hand", highlight = null, exhausted, onClick, onPointerDown, className = "" }, ref,
) {
  const face = card.atk !== undefined || card.cost !== undefined ? {
    cardId: card.cardId, cost: card.cost ?? 0, atk: card.atk ?? 0, hp: card.health ?? 0,
    silenced: !!card.silenced, damaged: !!card.damaged,
  } : null;
  const image = useCardImage(face);
  const meta = assets.cardMeta(card.cardId);
  const frame = `${SIZES[size]} rounded-lg select-none touch-none relative shrink-0 ${highlight ? RING[highlight] : ""} ${exhausted ? "opacity-70" : ""} ${className}`;

  if (image) {
    return (
      <div ref={ref} className={frame} onClick={onClick} onPointerDown={onPointerDown} data-entity={card.entityId} data-card={card.cardId}>
        <img src={image} alt={meta?.name ?? card.cardId} draggable={false} className="w-full h-full object-contain" />
      </div>
    );
  }

  const isMinion = card.type === undefined || card.type === "MINION";
  const compact = size === "board";
  return (
    <div ref={ref} onClick={onClick} onPointerDown={onPointerDown} data-entity={card.entityId} data-card={card.cardId}
      className={`${frame} bg-stone-800 border border-stone-600 text-stone-100 p-1.5 flex flex-col overflow-hidden`}>
      {card.cost !== undefined && (
        <span className="absolute top-0.5 left-0.5 w-7 h-7 rounded-full bg-sky-600 border-2 border-sky-200 grid place-items-center font-bold text-sm shadow">
          {card.cost}
        </span>
      )}
      <div className={`${compact ? "text-[10px] mt-5" : "text-sm mt-5"} font-semibold leading-tight text-center break-words`}>
        {meta?.name ?? card.cardId}
      </div>
      {!compact && meta?.text && (
        <div className="text-[10px] text-stone-300 mt-1 leading-snug overflow-hidden"
          dangerouslySetInnerHTML={{ __html: meta.text.replace(/<(?!\/?(b|i)>)[^>]*>/g, "") }} />
      )}
      <div className="flex flex-wrap gap-0.5 justify-center mt-1">
        {card.tags?.map((t) => (
          <span key={t} className="text-[9px] px-1 rounded bg-stone-600 text-amber-200 uppercase tracking-wide">{t}</span>
        ))}
      </div>
      {isMinion && card.atk !== undefined && (
        <div className="mt-auto flex justify-between items-end">
          <span className="w-7 h-7 rounded-full bg-amber-500 text-stone-950 font-bold grid place-items-center text-sm">{card.atk}</span>
          <span className={`w-7 h-7 rounded-full font-bold grid place-items-center text-sm ${card.damaged ? "bg-red-500 text-white" : "bg-rose-700 text-white"}`}>{card.health}</span>
        </div>
      )}
      {!isMinion && <div className="mt-auto text-[10px] text-center text-stone-400 uppercase">{card.type?.toLowerCase()}</div>}
    </div>
  );
});

const TAG_ORDER: [string, string][] = [
  ["taunt", "Taunt"], ["divine_shield", "Shield"], ["charge", "Charge"], ["windfury", "Windfury"],
  ["stealth", "Stealth"], ["frozen", "Frozen"], ["poisonous", "Poison"], ["silenced", "Silenced"],
];

export function tagsOf(m: unknown): string[] {
  const rec = m as Record<string, unknown>;
  return TAG_ORDER.filter(([k]) => rec[k]).map(([, label]) => label);
}

/** View of a card in hand (or the mulligan). */
export const handCardView = (c: HandCard): CardView => ({
  entityId: c.entity_id, cardId: c.card_id, cost: c.cost, atk: c.atk, health: c.health, type: c.type,
});

/** View of a minion on the board, with its live stats and keyword tags. */
export const minionView = (m: MinionState): CardView => ({
  entityId: m.entity_id, cardId: m.card_id, cost: m.cost, atk: m.atk, health: m.health,
  maxHealth: m.max_health, damaged: m.damaged, silenced: m.silenced, tags: tagsOf(m), type: "MINION",
});
