from hearthstone.enums import CardSet


def test_pool_is_the_release_pool(pool):
    assert len(pool) == 378
    sets = {c.card_set for c in pool.by_id.values()}
    # release-era Classic cards that are filed under the Hall of Fame today are included
    assert sets <= {CardSet.BASIC, CardSet.EXPERT1, CardSet.HOF}
    assert pool.get("EX1_016") and pool.get("EX1_298")  # Sylvanas, Ragnaros: Hall of Fame today
    assert pool.get("EX1_179") is None                   # a later Classic addition


def test_known_cards_and_copy_limits(pool):
    assert pool.get("CS2_029").name == "Fireball"
    leeroy = pool.get("EX1_116")
    assert leeroy.legendary and leeroy.max_copies == 1
    assert pool.get("CS2_029").max_copies == 2


def test_dbf_index_matches(pool):
    assert all(pool.get_dbf(c.dbf_id) is c for c in pool.by_id.values())
