import { Card } from "./Card";
import type { HandCard } from "../net/protocol";

interface Props {
  cards: HandCard[];
  playableIds: Set<number>;
  selectedId: number | null;
  onCardClick: (card: HandCard) => void;
}

export function Hand({ cards, playableIds, selectedId, onCardClick }: Props) {
  return (
    <div className="flex justify-center items-end gap-1 h-56 pb-2" data-testid="hand">
      {cards.map((c) => (
        <Card
          key={c.entity_id}
          size="hand"
          card={{ entityId: c.entity_id, cardId: c.card_id, cost: c.cost, atk: c.atk,
                  health: c.health, type: c.type }}
          highlight={c.entity_id === selectedId ? "selected" : playableIds.has(c.entity_id) ? "playable" : null}
          onClick={() => onCardClick(c)}
        />
      ))}
    </div>
  );
}
