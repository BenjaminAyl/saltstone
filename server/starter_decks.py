"""Two hardcoded Classic starter decks so a match can start immediately."""
from __future__ import annotations

from hearthstone.enums import CardClass

from card_pool import CardPool
from decks import encode_deck

# (name, count) lists. Card names resolve against the Basic/Classic pool.
_DRUID = [
    ("Innervate", 2), ("Wild Growth", 2), ("Claw", 2), ("Savage Roar", 2), ("Swipe", 2),
    ("Keeper of the Grove", 2), ("Druid of the Claw", 2), ("Force of Nature", 1),
    ("Ancient of War", 1), ("Starfire", 1), ("Loot Hoarder", 2), ("Harvest Golem", 2),
    ("Chillwind Yeti", 2), ("Sen'jin Shieldmasta", 2), ("Boulderfist Ogre", 2),
    ("Big Game Hunter", 1), ("Faceless Manipulator", 1), ("Cenarius", 1),
]
_WARRIOR = [
    ("Execute", 2), ("Fiery War Axe", 2), ("Whirlwind", 2), ("Slam", 2),
    ("Shield Block", 1), ("Brawl", 1), ("Mortal Strike", 1), ("Armorsmith", 2),
    ("Acolyte of Pain", 2), ("Gurubashi Berserker", 2), ("Shieldbearer", 2),
    ("Chillwind Yeti", 2), ("Sen'jin Shieldmasta", 2), ("Harvest Golem", 2),
    ("Boulderfist Ogre", 2), ("Grommash Hellscream", 1), ("Ysera", 1), ("Alexstrasza", 1),
]

STARTERS = {
    "druid": ("Classic Midrange Druid", CardClass.DRUID, _DRUID),
    "warrior": ("Classic Control Warrior", CardClass.WARRIOR, _WARRIOR),
}


def starter_card_ids(pool: CardPool, key: str) -> list[str]:
    _, _, entries = STARTERS[key]
    by_name = {}
    for c in pool.by_id.values():
        by_name.setdefault(c.name, c.card_id)
    ids: list[str] = []
    for name, count in entries:
        ids.extend([by_name[name]] * count)
    return ids


def starter_deck_code(pool: CardPool, key: str) -> str:
    _, card_class, _ = STARTERS[key]
    return encode_deck(pool, card_class, starter_card_ids(pool, key))
