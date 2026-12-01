"""Deck codes (Hearthstone deckstrings): encode, decode and validate."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from typing import Any

from hearthstone.deckstrings import Deck
from hearthstone.enums import CardClass, FormatType

from card_pool import CardPool

DECK_SIZE = 30
PLAYABLE_CLASSES = (
    CardClass.DRUID, CardClass.HUNTER, CardClass.MAGE, CardClass.PALADIN,
    CardClass.PRIEST, CardClass.ROGUE, CardClass.SHAMAN, CardClass.WARLOCK,
    CardClass.WARRIOR,
)


@dataclass
class DeckProblem:
    code: str
    message: str
    cards: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.cards:
            out["cards"] = self.cards
        return out


class DeckError(Exception):
    def __init__(self, problems: list[DeckProblem]) -> None:
        super().__init__("; ".join(p.message for p in problems))
        self.problems = problems


@dataclass
class ParsedDeck:
    card_class: CardClass
    hero_id: str
    card_ids: list[str]  # 30 entries, duplicates repeated


def _hero_dbf(card_class: CardClass) -> int:
    from fireplace import cards
    return cards.db[card_class.default_hero].dbf_id


def encode_deck(pool: CardPool, card_class: CardClass, card_ids: list[str]) -> str:
    deck = Deck()
    deck.heroes = [_hero_dbf(card_class)]
    deck.format = FormatType.FT_WILD
    deck.cards = [(pool.by_id[cid].dbf_id, n) for cid, n in Counter(card_ids).items()]
    return deck.as_deckstring


def decode_deck(pool: CardPool, code: str) -> ParsedDeck:
    """Decode and validate a deck code. Raises DeckError listing every problem."""
    from fireplace import cards

    try:
        raw = Deck.from_deckstring(str(code).strip())
    except Exception as exc:  # malformed base64 / varints / version
        raise DeckError([DeckProblem("BAD_DECK_CODE", f"Not a valid deck code ({exc})")])

    problems: list[DeckProblem] = []

    # hero -> class
    card_class = None
    if len(raw.heroes) != 1 or raw.heroes[0] not in cards.db.dbf:
        problems.append(DeckProblem("UNKNOWN_HERO", "Deck code has no recognised hero"))
    else:
        hero = cards.db[cards.db.dbf[raw.heroes[0]]]
        if hero.card_class in PLAYABLE_CLASSES:
            card_class = hero.card_class
        else:
            problems.append(DeckProblem("UNKNOWN_HERO", "That hero is not one of the nine classes"))

    ids: list[str] = []
    unknown: list[str] = []
    too_many: list[str] = []
    wrong_class: list[str] = []
    for dbf, count in raw.cards:
        pc = pool.get_dbf(dbf)
        if pc is None:
            name = cards.db[cards.db.dbf[dbf]].name if dbf in cards.db.dbf else f"dbfId {dbf}"
            unknown.append(name)
            continue
        limit = 1 if pc.legendary else 2
        if count > limit:
            too_many.append(f"{pc.name} (x{count}, max {limit})")
        if card_class is not None and pc.card_class not in (CardClass.NEUTRAL, card_class):
            wrong_class.append(pc.name)
        ids.extend([pc.card_id] * count)

    if unknown:
        problems.append(DeckProblem("CARD_NOT_IN_POOL",
                                    "Cards outside Basic/Classic", unknown))
    if too_many:
        problems.append(DeckProblem("TOO_MANY_COPIES", "Too many copies", too_many))
    if wrong_class:
        problems.append(DeckProblem("WRONG_CLASS", "Cards from another class", wrong_class))
    if not unknown and len(ids) != DECK_SIZE:
        problems.append(DeckProblem("WRONG_DECK_SIZE",
                                    f"Deck has {len(ids)} cards, needs {DECK_SIZE}"))
    if problems:
        raise DeckError(problems)
    assert card_class is not None
    return ParsedDeck(card_class, card_class.default_hero, ids)
