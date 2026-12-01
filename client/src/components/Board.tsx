import { motion } from "framer-motion";

import { Card, tagsOf } from "./Card";
import type { MinionState, PlayerState } from "../net/protocol";
import type { Ghost } from "../playback/fx";

export type Highlight = "target" | "attacker" | "selected" | null;

interface BoardProps {
  me: PlayerState;
  opponent: PlayerState;
  ghosts: Ghost[];
  summoned: ReadonlySet<number>;
  dying: ReadonlySet<number>;
  shake: boolean;
  highlightOf: (entityId: number) => Highlight;
  onEntityClick: (entityId: number) => void;
  onEntityPress: (entityId: number, e: React.PointerEvent<HTMLElement>) => void;
}

function HeroPanel({ p, highlight, onClick, onPress, label }: {
  p: PlayerState; highlight: Highlight; onClick: () => void;
  onPress: (e: React.PointerEvent<HTMLElement>) => void; label: string;
}) {
  const h = p.hero;
  const ring = highlight === "target" ? "ring-4 ring-red-500 cursor-crosshair"
    : highlight === "attacker" ? "ring-4 ring-emerald-400 cursor-pointer"
    : highlight === "selected" ? "ring-4 ring-amber-300" : "";
  return (
    <div className="flex items-center gap-4" data-testid={`hero-${label}`}>
      <div onClick={onClick} onPointerDown={onPress} data-entity={h.entity_id}
        className={`w-28 h-28 rounded-full bg-stone-700 border-2 border-stone-500 grid place-items-center relative touch-none ${ring}`}>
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

function Row({ minions, ghosts, summoned, dying, props, id }: {
  minions: MinionState[]; ghosts: MinionState[]; summoned: ReadonlySet<number>;
  dying: ReadonlySet<number>; props: BoardProps; id: string;
}) {
  const view = (m: MinionState, ghost: boolean) => (
    <Card size="board"
      card={{ entityId: m.entity_id, cardId: m.card_id, cost: m.cost, atk: m.atk, health: m.health,
              maxHealth: m.max_health, damaged: m.damaged, silenced: m.silenced, tags: tagsOf(m), type: "MINION" }}
      exhausted={!ghost && !m.can_attack && props.highlightOf(m.entity_id) === null}
      highlight={ghost ? null : props.highlightOf(m.entity_id)}
      onClick={ghost ? undefined : () => props.onEntityClick(m.entity_id)}
      onPointerDown={ghost ? undefined : (e) => props.onEntityPress(m.entity_id, e)} />
  );
  return (
    <div className="flex justify-center items-center gap-3 h-36 min-h-36" data-testid={id}>
      {[...ghosts.map((m) => ({ m, ghost: true })), ...minions.map((m) => ({ m, ghost: false }))]
        .sort((a, b) => a.m.position - b.m.position || Number(a.ghost) - Number(b.ghost))
        .map(({ m, ghost }) => (
          <motion.div key={`${m.entity_id}${ghost ? "g" : ""}`} layout
            // heavy downward slam for newly summoned minions; everything else just sits
            initial={summoned.has(m.entity_id) ? { y: -160, scale: 1.6, opacity: 0 } : false}
            animate={ghost && dying.has(m.entity_id)
              ? { opacity: 0, scale: 0.6, rotate: -12, y: 20 }
              : { y: 0, scale: 1, opacity: 1, rotate: 0 }}
            transition={ghost
              ? { duration: 0.3 }
              : { type: "spring", stiffness: 520, damping: 15, mass: 1.3 }}>
            {view(m, ghost)}
          </motion.div>
        ))}
    </div>
  );
}

export function Board(props: BoardProps) {
  const { me, opponent, ghosts, summoned, dying, shake } = props;
  const g = (side: "me" | "opponent") => ghosts.filter((x) => x.side === side).map((x) => x.minion);
  return (
    <div className={`flex flex-col gap-2 ${shake ? "board-shake" : ""}`} data-testid="board" data-shaking={shake}>
      <HeroPanel p={opponent} label="opponent" highlight={props.highlightOf(opponent.hero.entity_id)}
        onClick={() => props.onEntityClick(opponent.hero.entity_id)}
        onPress={(e) => props.onEntityPress(opponent.hero.entity_id, e)} />
      <Row id="opp-board" minions={opponent.board} ghosts={g("opponent")} summoned={summoned} dying={dying} props={props} />
      <div className="h-px bg-stone-700" />
      <Row id="my-board" minions={me.board} ghosts={g("me")} summoned={summoned} dying={dying} props={props} />
      <HeroPanel p={me} label="me" highlight={props.highlightOf(me.hero.entity_id)}
        onClick={() => props.onEntityClick(me.hero.entity_id)}
        onPress={(e) => props.onEntityPress(me.hero.entity_id, e)} />
    </div>
  );
}
