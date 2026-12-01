from hearthstone.enums import CardSet

from card_pool import POOL_SETS, build_pool


def test_pool_only_basic_and_classic():
    pool = build_pool()
    assert len(pool) > 300
    assert {c.card_set for c in pool.by_id.values()} <= set(POOL_SETS)
    assert CardSet.CORE not in POOL_SETS  # modern Core is excluded


def test_known_cards_present():
    pool = build_pool()
    assert pool.get("CS2_029").name == "Fireball"
    leeroy = pool.get("EX1_116")
    assert leeroy.legendary and leeroy.cost == 5


def test_dbf_index_matches():
    pool = build_pool()
    for c in pool.by_id.values():
        assert pool.get_dbf(c.dbf_id) is c
