from hearthstone.enums import CardSet

from card_pool import POOL_SETS, build_pool


def test_pool_is_the_release_pool():
    pool = build_pool()
    assert len(pool) == 378
    sets = {c.card_set for c in pool.by_id.values()}
    assert sets <= {*POOL_SETS, CardSet.HOF}  # release-era Classic cards now filed under the Hall of Fame
    assert CardSet.CORE not in sets            # modern Core is excluded
    assert pool.get("EX1_016") and pool.get("EX1_298")  # Sylvanas, Ragnaros: Hall of Fame today
    assert pool.get("EX1_179") is None                   # a later Classic addition


def test_known_cards_present():
    pool = build_pool()
    assert pool.get("CS2_029").name == "Fireball"
    leeroy = pool.get("EX1_116")
    assert leeroy.legendary and leeroy.cost == 4  # 5 today, 4 at release


def test_dbf_index_matches():
    pool = build_pool()
    for c in pool.by_id.values():
        assert pool.get_dbf(c.dbf_id) is c
