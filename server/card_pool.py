"""The card pool: Basic + Classic cards as they were at release (March 2014).

Which cards exist and how they behave come from classic2014.py (release data plus script
reverts). `OVERRIDES` below is a hook for your own tweaks, applied on top.

NOTE: in the `hearthstone` package, CardSet.CORE is the *modern* Core set. The original
Basic set is CardSet.BASIC and Classic is CardSet.EXPERT1; some release-era Classic
cards now live in the Hall of Fame set, which is why the pool is a list of IDs.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from hearthstone.enums import CardClass, CardSet, Rarity

import classic2014

POOL_SETS = (CardSet.BASIC, CardSet.EXPERT1)  # historical; the pool itself is release_2014.json

# Your own tweaks on top of the 2014 release data: card_id -> {GameTag name: value},
# e.g. {"EX1_116": {"COST": 5}}. Empty by default.
OVERRIDES: dict[str, dict[str, int]] = {}


@dataclass(frozen=True)
class PoolCard:
    card_id: str
    dbf_id: int
    name: str
    card_class: CardClass
    rarity: Rarity
    card_set: CardSet
    cost: int

    @property
    def legendary(self) -> bool:
        return self.rarity == Rarity.LEGENDARY


class CardPool:
    def __init__(self) -> None:
        self.by_id: dict[str, PoolCard] = {}
        self.by_dbf: dict[int, PoolCard] = {}

    def __len__(self) -> int:
        return len(self.by_id)

    def get(self, card_id: str) -> PoolCard | None:
        return self.by_id.get(card_id)

    def get_dbf(self, dbf_id: int) -> PoolCard | None:
        return self.by_dbf.get(dbf_id)


_ready = False


def ensure_ready() -> None:
    """Load Fireplace's card database and apply the 2014 release data (once)."""
    global _ready
    from fireplace import cards

    if not cards.db.initialized:
        cards.db.initialize()
    if not _ready:
        classic2014.apply(cards.db, OVERRIDES)
        _ready = True


def build_pool() -> CardPool:
    from fireplace import cards

    ensure_ready()
    pool = CardPool()
    for card_id in classic2014.release_pool_ids():
        c = cards.db[card_id]
        pc = PoolCard(
            card_id=card_id,
            dbf_id=c.dbf_id,
            name=c.name,
            card_class=c.card_class,
            rarity=c.rarity,
            card_set=c.card_set,
            cost=c.cost,
        )
        pool.by_id[card_id] = pc
        pool.by_dbf[pc.dbf_id] = pc
    if not len(pool):
        raise RuntimeError("Card pool is empty: card data failed to load")
    return pool
