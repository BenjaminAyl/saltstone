"""Classic/Basic card pool, built once from Fireplace's card database.

NOTE: in the `hearthstone` package, CardSet.CORE is the *modern* Core set.
The original Basic set is CardSet.BASIC and Classic is CardSet.EXPERT1.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from hearthstone.enums import CardClass, CardSet, Rarity

POOL_SETS = (CardSet.BASIC, CardSet.EXPERT1)

# Rebalance hook: card_id -> {tag_name: value}. Intentionally empty in v1.
# Values must be verified against a real patch history before being entered.
OVERRIDES: dict[str, dict[str, Any]] = {}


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


def apply_overrides(db: Any, overrides: dict[str, dict[str, Any]]) -> None:
    """Apply stat overrides to Fireplace's card objects (no-op while empty)."""
    for card_id, tags in overrides.items():
        card = db[card_id]
        for name, value in tags.items():
            setattr(card, name, value)


def build_pool() -> CardPool:
    from fireplace import cards

    if not cards.db.initialized:
        cards.db.initialize()
    apply_overrides(cards.db, OVERRIDES)

    pool = CardPool()
    for card_id, c in cards.db.items():
        if not c.collectible or c.card_set not in POOL_SETS:
            continue
        # Hero cards and hero powers are not deck cards.
        if c.type.name in ("HERO", "HERO_POWER"):
            continue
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
