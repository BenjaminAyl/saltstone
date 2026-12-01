import pytest
from hearthstone.deckstrings import Deck
from hearthstone.enums import CardClass, FormatType

from card_pool import build_pool
from decks import DeckError, decode_deck, encode_deck
from starter_decks import STARTERS, starter_card_ids, starter_deck_code

POOL = build_pool()


def codes(exc):
    return {p.code for p in exc.value.problems}


@pytest.mark.parametrize("key", list(STARTERS))
def test_starters_validate_and_round_trip(key):
    code = starter_deck_code(POOL, key)
    parsed = decode_deck(POOL, code)
    assert parsed.card_class == STARTERS[key][1]
    assert sorted(parsed.card_ids) == sorted(starter_card_ids(POOL, key))
    assert len(parsed.card_ids) == 30


def test_garbage_code():
    with pytest.raises(DeckError) as e:
        decode_deck(POOL, "not a deck code")
    assert codes(e) == {"BAD_DECK_CODE"}


def _code(card_class, entries):
    d = Deck()
    from fireplace import cards
    d.heroes = [cards.db[card_class.default_hero].dbf_id]
    d.format = FormatType.FT_WILD
    d.cards = entries
    return d.as_deckstring


def test_rules_reported_together():
    fireball = POOL.get("CS2_029").dbf_id         # Mage
    leeroy = POOL.get("EX1_116").dbf_id           # Legendary neutral
    entries = [(fireball, 2), (leeroy, 2)]        # wrong class, too many, short deck
    with pytest.raises(DeckError) as e:
        decode_deck(POOL, _code(CardClass.WARRIOR, entries))
    assert codes(e) == {"WRONG_CLASS", "TOO_MANY_COPIES", "WRONG_DECK_SIZE"}


def test_card_outside_pool():
    from fireplace import cards
    modern = next(c for c in cards.db.values()
                  if c.collectible and POOL.get(c.id) is None and c.dbf_id in cards.db.dbf)
    with pytest.raises(DeckError) as e:
        decode_deck(POOL, _code(CardClass.MAGE, [(modern.dbf_id, 1)]))
    assert "CARD_NOT_IN_POOL" in codes(e)
