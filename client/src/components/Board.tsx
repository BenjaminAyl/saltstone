import { Card, tagsOf } from "./Card";
import type { MinionState, PlayerState } from "../net/protocol";

export type Highlight = "target" | "attacker" | "selected" | null;

interface BoardProps {
  me: PlayerState;
  opponent: PlayerState;
  highlightOf: (entityId: number) => Highlight;
  onEntityClick: (entityId: number) => void;
}

function HeroPanel({ p, highlight, onClick, label }: {
  p: PlayerState; highlight: Highlight; onClick: () => void; label: string;
}) {
  const h = p.hero;
  const ring = highlight === "target" ? "ring-4 ring-red-500 cursor-crosshair"
    : highlight === "attacker" ? "ring-4 ring-emerald-400 cursor-pointer"
    : highlight === "selected" ? "ring-4 ring-amber-300" : "";
  return (
    <div className="flex items-center gap-4" data-testid={`hero-${label}`}>
      <div onClick={onClick} data-entity={h.entity_id}
        className={`w-28 h-28 rounded-full bg-stone-700 border-2 border-stone-500 grid place-items-center relative ${ring}`}>
        <div className="text-xs text-center px-2">{p.name}</div>
        {h.atk > 0 && <span className="absolute -left-2 bottom-0 w-8 h-8 rounded-full bg-amber-500 text-stone-950 font-bold grid place-items-center">{h.atk}</span>}
        <span className="absolute -right-2 bottom-0 w-9 h-9 rounded-full bg-rose-700 font-bold grid place-items-center">{h.health}</span>
        {h.armor > 0 && <span className="absolute -right-2 top-0 w-8 h-8 rounded-full bg-slate-400 text-stone-950 font-bold grid place-items-center">{h.armor}</span>}
        {h.frozen && <span className="absolute top-0 text-[10px] bg-sky-300 text-stone-900 px-1 rounded">Frozen</span>}
      </div>
      <div className="text-sm space-y-1">
        <div data-testid={`mana-${label}`}>
          <span className="text-sky-300 font-semibold">{p.mana}/{p.max_mana}</span> mana
          {p.overload_next > 0 && <span className="text-amber-300"> (−{p.overload_next} next)</span>}
        </div>
        <div className="text-stone-400">hand {p.hand_count} · deck {p.deck_count}{p.secret_count > 0 && ` · secrets ${p.secret_count}`}</div>
        {h.weapon && <div className="text-stone-200">Weapon {h.weapon.atk}/{h.weapon.durability ?? "?"}</div>}
      </div>
    </div>
  );
}

function Row({ minions, highlightOf, onEntityClick, id }: {
  minions: MinionState[]; highlightOf: BoardProps["highlightOf"]; onEntityClick: (id: number) => void; id: string;
}) {
  return (
    <div className="flex justify-center items-center gap-3 h-36 min-h-36" data-testid={id}>
      {minions.map((m) => (
        <Card key={m.entity_id} size="board"
          card={{ entityId: m.entity_id, cardId: m.card_id, cost: m.cost, atk: m.atk, health: m.health,
                  maxHealth: m.max_health, damaged: m.damaged, silenced: m.silenced, tags: tagsOf(m), type: "MINION" }}
          exhausted={!m.can_attack && highlightOf(m.entity_id) === null}
          highlight={highlightOf(m.entity_id)}
          onClick={() => onEntityClick(m.entity_id)} />
      ))}
    </div>
  );
}

export function Board({ me, opponent, highlightOf, onEntityClick }: BoardProps) {
  return (
    <div className="flex flex-col gap-2" data-testid="board">
      <HeroPanel p={opponent} label="opponent" highlight={highlightOf(opponent.hero.entity_id)}
        onClick={() => onEntityClick(opponent.hero.entity_id)} />
      <Row id="opp-board" minions={opponent.board} highlightOf={highlightOf} onEntityClick={onEntityClick} />
      <div className="h-px bg-stone-700" />
      <Row id="my-board" minions={me.board} highlightOf={highlightOf} onEntityClick={onEntityClick} />
      <HeroPanel p={me} label="me" highlight={highlightOf(me.hero.entity_id)}
        onClick={() => onEntityClick(me.hero.entity_id)} />
    </div>
  );
}
