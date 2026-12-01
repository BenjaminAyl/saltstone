import json

import pytest
from hearthstone.enums import CardClass

from engine import ActionError
from session import GameSession

RAIDER, FOOTMAN, COIN = "CS2_168", "CS1_042", "GAME_005"
HERO = CardClass.WARRIOR.default_hero


def make(seed=3):
    s = GameSession([RAIDER] * 30, HERO, [FOOTMAN] * 30, HERO, seed=seed)
    return s


def mull(s):
    for seat in (0, 1):
        s.apply(seat, {"type": "mulligan", "replace_ids": []})


def current(s):
    return s.engine.players.index(s.engine.game.current_player)


def test_snapshot_shape_and_counts():
    s = make()
    for seat in (0, 1):
        snap = s.snapshot(seat)
        st = snap["state"]
        assert st["phase"] == "mulligan"
        assert len(st["me"]["hand"]) == st["me"]["hand_count"]
        assert "hand" not in st["opponent"]
        assert st["opponent"]["hand_count"] == len(s.engine.players[1 - seat].hand)
        assert st["me"]["deck_count"] == len(s.engine.players[seat].deck)
        assert snap["legal"]["mulligan"]["card_ids"]


def test_no_hidden_ids_leak_before_cards_are_played():
    s = make()
    mull(s)
    seat_msgs = [json.dumps(s.snapshot(v)) for v in (0, 1)]
    own_card = {0: RAIDER, 1: FOOTMAN}
    for v in (0, 1):
        opp_card = own_card[1 - v]
        assert opp_card not in seat_msgs[v]          # opponent hand/deck contents
    # the Coin is only ever in the second player's hand
    second = 1 - current(s)
    assert COIN in seat_msgs[second]
    assert COIN not in seat_msgs[1 - second]


def test_event_redaction_for_opponent_draw():
    s = make()
    mull(s)
    first = current(s)
    updates = s.apply(first, {"type": "end_turn"})
    # second player draws at turn start: owner sees it, other player does not
    second = 1 - first
    mine = [e for e in updates[second]["events"] if e["type"] == "CARD_DRAWN"]
    theirs = [e for e in updates[first]["events"] if e["type"] == "CARD_DRAWN"]
    assert mine and "card_id" in mine[0] and "entity_id" in mine[0]
    assert theirs and "card_id" not in theirs[0] and "entity_id" not in theirs[0]
    assert FOOTMAN not in json.dumps(updates[first]) or first == 1  # sanity, see next test


def test_played_card_becomes_public():
    s = make()
    mull(s)
    a = current(s)
    card = s.engine.players[a].hand[0]
    updates = s.apply(a, {"type": "play_card", "card_id": card.entity_id})
    played = [e for e in updates[1 - a]["events"] if e["type"] == "CARD_PLAYED"][0]
    assert played["card_id"] == card.id
    assert updates[1 - a]["state"]["opponent"]["board"][0]["card_id"] == card.id


def test_legal_actions_follow_turn_and_mana():
    s = make()
    mull(s)
    a = current(s)
    legal_a, legal_b = s.snapshot(a)["legal"], s.snapshot(1 - a)["legal"]
    assert legal_a["end_turn"] and not legal_b["end_turn"]
    assert legal_a["play"] and legal_a["play"][0]["positions"] == [0]
    assert legal_a["hero_power"] is None  # 1 mana, power costs 2
    assert not legal_b["play"] and not legal_b["attack"]


def test_request_id_is_idempotent_and_seq_increments():
    s = make()
    mull(s)
    a = current(s)
    seq0 = s.seq
    first = s.apply(a, {"type": "end_turn", "request_id": "r1"})
    again = s.apply(a, {"type": "end_turn", "request_id": "r1"})
    assert s.seq == seq0 + 1
    assert set(again) == {a} and again[a] == first[a]
    assert first[a]["request_id"] == "r1" and "request_id" not in first[1 - a]


def test_rejected_action_does_not_change_seq():
    s = make()
    mull(s)
    seq0 = s.seq
    with pytest.raises(ActionError):
        s.apply(1 - current(s), {"type": "end_turn"})
    assert s.seq == seq0
