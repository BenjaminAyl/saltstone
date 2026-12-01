import pytest
from hearthstone.deckstrings import Deck
from hearthstone.enums import CardClass, FormatType

from decks import DeckError, decode_deck, hero_dbf
from starter_decks import STARTERS, starter_card_ids, starter_deck_code


def codes(exc):
    return {p.code for p in exc.value.problems}


@pytest.mark.parametrize("key", list(STARTERS))
def test_starters_validate_and_round_trip(key, pool):
    code = starter_deck_code(pool, key)
    parsed = decode_deck(pool, code)
    assert parsed.card_class == STARTERS[key][1]
    assert sorted(parsed.card_ids) == sorted(starter_card_ids(pool, key))
    assert len(parsed.card_ids) == 30


def test_garbage_code(pool):
    with pytest.raises(DeckError) as e:
        decode_deck(pool, "not a deck code")
    assert codes(e) == {"BAD_DECK_CODE"}


def _code(card_class, entries):
    d = Deck()
    d.heroes = [hero_dbf(card_class)]
    d.format = FormatType.FT_WILD
    d.cards = entries
    return d.as_deckstring


def test_rules_reported_together(pool):
    fireball = pool.get("CS2_029").dbf_id         # Mage
    leeroy = pool.get("EX1_116").dbf_id           # Legendary neutral
    entries = [(fireball, 2), (leeroy, 2)]        # wrong class, too many, short deck
    with pytest.raises(DeckError) as e:
        decode_deck(pool, _code(CardClass.WARRIOR, entries))
    assert codes(e) == {"WRONG_CLASS", "TOO_MANY_COPIES", "WRONG_DECK_SIZE"}


def test_card_outside_pool(pool):
    from fireplace import cards
    modern = next(c for c in cards.db.values()
                  if c.collectible and pool.get(c.id) is None and c.dbf_id in cards.db.dbf)
    with pytest.raises(DeckError) as e:
        decode_deck(pool, _code(CardClass.MAGE, [(modern.dbf_id, 1)]))
    assert "CARD_NOT_IN_POOL" in codes(e)
