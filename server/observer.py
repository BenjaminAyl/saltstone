"""Records an ordered, depth-annotated event log from Fireplace's manager hooks.

Fireplace's GameManager already notifies registered observers about block
boundaries (action_start/action_end), game-level actions (attack, play, death,
turn changes) and targeted actions (damage, heal, draw, summon, ...). We
translate those into plain-dict events the serializer can redact per viewer.
"""
from __future__ import annotations

from typing import Any

from fireplace.managers import BaseObserver
from hearthstone.enums import CardType


def _eid(entity: Any) -> int | None:
    return getattr(entity, "entity_id", None) if entity is not None else None


def _cid(entity: Any) -> str | None:
    cid = getattr(entity, "id", None)
    return cid if isinstance(cid, str) else None


class EventRecorder(BaseObserver):
    def __init__(self) -> None:
        self.events: list[dict[str, Any]] = []
        self._seq = 0
        self._block_causes: list[int | None] = []
        self._last_top_seq: int | None = None
        self.recording = False

    # -- lifecycle -----------------------------------------------------
    def begin(self) -> None:
        """Start a fresh capture for one client action."""
        self.events = []
        self._seq = 0
        self._block_causes = []
        self._last_top_seq = None
        self.recording = True

    def end(self) -> list[dict[str, Any]]:
        self.recording = False
        out, self.events = self.events, []
        return out

    # -- internals -----------------------------------------------------
    def _emit(self, type_: str, **fields: Any) -> dict[str, Any]:
        if not self.recording:
            return {}
        ev: dict[str, Any] = {"seq": self._seq, "type": type_,
                              "depth": len(self._block_causes)}
        cause = self._block_causes[-1] if self._block_causes else None
        if cause is not None:
            ev["cause"] = cause
        for k, v in fields.items():
            if v is not None:
                ev[k] = v
        self._seq += 1
        if not self._block_causes:
            self._last_top_seq = ev["seq"]
        self.events.append(ev)
        return ev

    # -- block boundaries (depth / cause tracking) ---------------------
    def action_start(self, type, source, index, target):  # noqa: A002
        self._block_causes.append(self._seq - 1 if self._seq else None)

    def action_end(self, type, source):  # noqa: A002
        if self._block_causes:
            self._block_causes.pop()

    # -- game-level actions --------------------------------------------
    def game_action(self, action, source, *args):
        name = type(action).__name__
        if name == "Attack":
            attacker, defender = args
            self._emit("ATTACK", source_id=_eid(attacker), target_id=_eid(defender),
                       card_id=_cid(attacker))
        elif name == "Play":
            player = source
            card, target, index, _choose = args
            self._emit("CARD_PLAYED", entity_id=_eid(card), card_id=_cid(card),
                       source_id=_eid(player), target_id=_eid(target),
                       position=index, owner_id=_eid(player),
                       hidden_card=True if getattr(card, "secret", False) else None)
            if card.type == CardType.MINION:
                self._emit("MINION_SUMMONED", entity_id=_eid(card), card_id=_cid(card),
                           source_id=_eid(player),
                           position=max(card.zone_position - 1, 0))
        elif name == "Activate":
            player, heropower, target, _choose = args
            self._emit("HERO_POWER", entity_id=_eid(heropower), card_id=_cid(heropower),
                       source_id=_eid(player), target_id=_eid(target))
        elif name == "Death":
            (card,) = args
            self._emit("DEATH", entity_id=_eid(card), card_id=_cid(card))
        elif name == "BeginTurn":
            (player,) = args
            self._emit("TURN_START", entity_id=_eid(player))
        elif name == "EndTurn":
            (player,) = args
            self._emit("TURN_END", entity_id=_eid(player))

    # -- targeted actions ----------------------------------------------
    def targeted_action(self, action, source, target, *args):
        name = type(action).__name__
        if name == "Damage":
            self._emit("DAMAGE_DEALT", source_id=_eid(source), target_id=_eid(target),
                       amount=args[0] if args else None)
        elif name == "Heal":
            self._emit("HEALED", source_id=_eid(source), target_id=_eid(target),
                       amount=args[0] if args else None)
        elif name == "Draw":
            card = args[0] if args else None
            self._emit("CARD_DRAWN", entity_id=_eid(card), card_id=_cid(card),
                       owner_id=_eid(target))
        elif name == "Summon":
            card = args[0] if args else None
            kind = "MINION_SUMMONED" if getattr(card, "type", None) == CardType.MINION \
                else "WEAPON_EQUIPPED"
            self._emit(kind, entity_id=_eid(card), card_id=_cid(card),
                       source_id=_eid(source), owner_id=_eid(target),
                       position=max(card.zone_position - 1, 0)
                       if kind == "MINION_SUMMONED" else None)
        elif name == "Silence":
            self._emit("SILENCED", source_id=_eid(source), target_id=_eid(target))
        elif name == "Buff":
            self._emit("BUFFED", source_id=_eid(source), target_id=_eid(target))
        elif name == "Reveal":
            self._emit("SECRET_TRIGGERED", entity_id=_eid(target), card_id=_cid(target))
        elif name == "Fatigue":
            self._emit("FATIGUE", target_id=_eid(target),
                       amount=args[0] if args else None)
