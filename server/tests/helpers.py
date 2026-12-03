"""Shared test setup: card constants and quick engine/session builders."""
from hearthstone.enums import CardClass

from engine import GameEngine
from session import GameSession

RAIDER = "CS2_168"    # Murloc Raider, 1 mana 2/1
FOOTMAN = "CS1_042"   # Goldshire Footman, 1 mana 1/2 Taunt
COIN = "GAME_005"
WARRIOR = CardClass.WARRIOR.default_hero


def mulligan_all(target: GameEngine | GameSession) -> None:
    """Both seats keep their opening hand (works on an engine or a session)."""
    act = target.apply if isinstance(target, GameSession) else target.execute
    for seat in (0, 1):
        act(seat, {"type": "mulligan", "replace_ids": []})


def current_seat(engine: GameEngine) -> int:
    return engine.players.index(engine.game.current_player)


def make_engine(seed=1, deck1=RAIDER, deck2=FOOTMAN, hero1=WARRIOR, hero2=WARRIOR, mulligan=False) -> GameEngine:
    e = GameEngine([deck1] * 30, hero1, [deck2] * 30, hero2, seed=seed)
    e.start()
    if mulligan:
        mulligan_all(e)
    return e


def make_session(seed=3, mulligan=False) -> GameSession:
    s = GameSession([RAIDER] * 30, WARRIOR, [FOOTMAN] * 30, WARRIOR, seed=seed)
    if mulligan:
        mulligan_all(s)
    return s
