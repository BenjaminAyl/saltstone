import { motion } from "framer-motion";

import { Card } from "./Card";
import type { HandCard, LegalPlay } from "../net/protocol";

interface Props {
  cards: HandCard[];
  playable: Map<number, LegalPlay>;
  selectedId: number | null;
  disabled: boolean;
  onCardClick: (card: HandCard) => void;
  /** Dropped over the battlefield (non-targeted cards). */
  onDropPlay: (card: HandCard, point: { x: number; y: number }) => void;
  /** Pointer pressed on a card that needs a target: start the arrow. */
  onTargetPress: (card: HandCard, e: React.PointerEvent<HTMLElement>) => void;
}

const DROP_LINE = 0.62; // releasing above this fraction of the viewport height counts as a play

export function Hand({ cards, playable, selectedId, disabled, onCardClick, onDropPlay, onTargetPress }: Props) {
  const mid = (cards.length - 1) / 2;
  return (
    <div className="flex justify-center items-end h-56 pb-2" data-testid="hand">
      {cards.map((c, i) => {
        const entry = playable.get(c.entity_id);
        const canPlay = !disabled && !!entry;
        const needsTarget = !!entry && (entry.targets.length > 0 || !!entry.choices);
        const off = i - mid;
        return (
          <motion.div
            key={c.entity_id}
            layout
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: Math.abs(off) ** 2 * 4, rotate: off * 4, opacity: 1 }}
            whileHover={{ scale: 1.4, rotate: 0, y: -64, zIndex: 50 }}
            whileDrag={{ scale: 1.12, rotate: 0, zIndex: 60 }}
            drag={canPlay && !needsTarget}
            dragSnapToOrigin
            dragElastic={0.4}
            dragMomentum={false}
            transition={{ type: "spring", stiffness: 380, damping: 26 }}
            style={{ transformOrigin: "50% 100%", marginInline: -6, zIndex: i }}
            onDragEnd={(_, info) => {
              if (info.point.y < window.innerHeight * DROP_LINE) onDropPlay(c, info.point);
            }}
          >
            <Card
              size="hand"
              card={{ entityId: c.entity_id, cardId: c.card_id, cost: c.cost, atk: c.atk, health: c.health, type: c.type }}
              highlight={c.entity_id === selectedId ? "selected" : canPlay ? "playable" : null}
              onClick={() => onCardClick(c)}
              onPointerDown={canPlay && needsTarget ? (e) => onTargetPress(c, e) : undefined}
            />
          </motion.div>
        );
      })}
    </div>
  );
}
