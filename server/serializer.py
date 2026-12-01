"""Per-viewer serialization: sanitized state, redacted events, legal actions.

Hidden information rule: a viewer never receives the card IDs or entity IDs of
the opponent's hand, either deck's contents/order, or the opponent's secrets.
Only counts are sent for those zones.
"""
from __future__ import annotations

from typing import Any

from hearthstone.enums import CardType, Zone

from engine import GameEngine, ActionError


def _b(entity: Any, name: str) -> bool:
    return bool(getattr(entity, name, False))


def _card_brief(card: Any) -> dict[str, Any]:
    out: dict[str, Any] = {
        "entity_id": card.entity_id,
        "card_id": card.id,
        "type": CardType(card.type).name,
        "cost": getattr(card, "cost", 0),
    }
    if card.type == CardType.MINION:
        out["atk"] = card.atk
        out["health"] = card.health
    elif card.type == CardType.WEAPON:
        out["atk"] = card.atk
        out["durability"] = getattr(card, "durability", None)
    return out


def _minion(card: Any, position: int) -> dict[str, Any]:
    return {
        "entity_id": card.entity_id,
        "card_id": card.id,
        "position": position,
        "cost": getattr(card, "cost", 0),
        "atk": card.atk,
        "health": card.health,
        "max_health": card.max_health,
        "damaged": card.damage > 0,
        "taunt": _b(card, "taunt"),
        "divine_shield": _b(card, "divine_shield"),
        "charge": _b(card, "charge"),
        "windfury": _b(card, "windfury"),
        "stealth": _b(card, "stealthed"),
        "frozen": _b(card, "frozen"),
        "silenced": _b(card, "silenced"),
        "poisonous": _b(card, "poisonous"),
        "can_attack": bool(card.controller.current_player and card.can_attack()),
    }


def _hero(player: Any) -> dict[str, Any]:
    hero = player.hero
    weapon = player.weapon
    power = hero.power
    out: dict[str, Any] = {
        "entity_id": hero.entity_id,
        "card_id": hero.id,
        "atk": hero.atk,
        "health": hero.health,
        "max_health": hero.max_health,
        "armor": hero.armor,
        "frozen": _b(hero, "frozen"),
        "can_attack": bool(player.current_player and hero.can_attack()),
        "weapon": None,
        "power": None,
    }
    if weapon is not None:
        out["weapon"] = {"entity_id": weapon.entity_id, "card_id": weapon.id,
                         "atk": weapon.atk, "durability": getattr(weapon, "durability", None)}
    if power is not None:
        out["power"] = {"entity_id": power.entity_id, "card_id": power.id,
                        "cost": power.cost, "used": bool(power.exhausted)}
    return out


def _player(player: Any, seat: int, own: bool) -> dict[str, Any]:
    out: dict[str, Any] = {
        "seat": seat,
        "entity_id": player.entity_id,
        "name": player.name,
        "hero": _hero(player),
        "mana": player.mana,
        "max_mana": player.max_mana,
        "overload_next": getattr(player, "overload", 0) or getattr(player, "overloaded", 0),
        "board": [_minion(m, i) for i, m in enumerate(player.field)],
        "hand_count": len(player.hand),
        "deck_count": len(player.deck),
        "secret_count": len(player.secrets),
    }
    if own:
        out["hand"] = [_card_brief(c) for c in player.hand]
        out["secrets"] = [{"entity_id": s.entity_id, "card_id": s.id} for s in player.secrets]
    return out


def serialize_state(engine: GameEngine, viewer: int) -> dict[str, Any]:
    game = engine.game
    me, opp = engine.players[viewer], engine.players[1 - viewer]
    winner = engine.winner()
    phase = engine.phase
    return {
        "phase": phase,
        "turn": game.turn,
        "current_seat": engine.players.index(game.current_player)
        if phase == "playing" and game.current_player in engine.players else None,
        "winner_seat": engine.players.index(winner) if winner else None,
        "me": _player(me, viewer, own=True),
        "opponent": _player(opp, 1 - viewer, own=False),
        "mulligan_done": {
            "me": not engine.mulligan_pending(me),
            "opponent": not engine.mulligan_pending(opp),
        },
    }


# -- events -------------------------------------------------------------
_PUBLIC_ONLY_OWNER_SEES = {"CARD_DRAWN"}


def redact_events(engine: GameEngine, events: list[dict[str, Any]], viewer: int
                  ) -> list[dict[str, Any]]:
    me = engine.players[viewer]
    out = []
    for ev in events:
        ev = dict(ev)
        owner = ev.get("owner_id")
        mine = owner is None or owner == me.entity_id
        if ev["type"] in _PUBLIC_ONLY_OWNER_SEES and not mine:
            ev.pop("entity_id", None)
            ev.pop("card_id", None)
        elif ev["type"] == "CARD_PLAYED" and ev.pop("hidden_card", False) and not mine:
            ev.pop("card_id", None)  # an opponent's secret is not revealed when played
        ev.pop("hidden_card", None)
        out.append(ev)
    return out


# -- legal actions --------------------------------------------------------
def legal_actions(engine: GameEngine, seat: int) -> dict[str, Any]:
    player = engine.players[seat]
    legal: dict[str, Any] = {"play": [], "attack": [], "hero_power": None,
                             "end_turn": False, "mulligan": None, "choice": None}
    if engine.finished:
        return legal
    if engine.mulligan_pending(player):
        legal["mulligan"] = {"card_ids": [c.entity_id for c in player.choice.cards]}
        return legal
    if engine.phase != "playing" or engine.game.current_player is not player:
        return legal
    if player.choice is not None:
        legal["choice"] = {"options": [c.entity_id for c in player.choice.cards]}
        return legal

    legal["end_turn"] = True
    for card in player.hand:
        if not card.is_playable():
            continue
        entry: dict[str, Any] = {"card_id": card.entity_id}
        if card.type == CardType.MINION:
            entry["positions"] = list(range(len(player.field) + 1))
        if card.must_choose_one:
            entry["choices"] = [
                {"index": i, "targets": [t.entity_id for t in opt.play_targets]
                 if opt.requires_target() else []}
                for i, opt in enumerate(card.choose_cards)
                if opt.is_playable()
            ]
        entry["targets"] = [t.entity_id for t in card.play_targets] \
            if card.requires_target() else []
        legal["play"].append(entry)

    for attacker in [player.hero, *player.field]:
        if attacker.can_attack():
            legal["attack"].append({
                "attacker_id": attacker.entity_id,
                "targets": [t.entity_id for t in attacker.attack_targets],
            })

    power = player.hero.power
    if power is not None and power.is_usable():
        legal["hero_power"] = {
            "power_id": power.entity_id,
            "targets": [t.entity_id for t in power.play_targets]
            if power.requires_target() else [],
        }
    return legal


__all__ = ["serialize_state", "redact_events", "legal_actions", "ActionError", "Zone"]
