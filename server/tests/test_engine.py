import pytest
from hearthstone.enums import CardClass

from engine import ActionError, GameEngine

RAIDER = "CS2_168"    # Murloc Raider, 1 mana 2/1
FOOTMAN = "CS1_042"   # Goldshire Footman, 1 mana 1/2 Taunt
WARRIOR = CardClass.WARRIOR.default_hero


def make(seed=1, d1=RAIDER, d2=FOOTMAN):
    e = GameEngine([d1] * 30, WARRIOR, [d2] * 30, WARRIOR, seed=seed)
    e.start()
    return e


def seat_of_current(e):
    return e.players.index(e.game.current_player)


def finish_mulligan(e):
    assert e.phase == "mulligan"
    for seat in (0, 1):
        e.execute(seat, {"type": "mulligan", "replace_ids": []})
    assert e.phase == "playing"


def hand_card(e, seat):
    return e.players[seat].hand[0]


def types(events):
    return [ev["type"] for ev in events]


def test_mulligan_then_play():
    e = make()
    finish_mulligan(e)
    first = seat_of_current(e)
    card = hand_card(e, first)
    events = e.execute(first, {"type": "play_card", "card_id": card.entity_id})
    assert "CARD_PLAYED" in types(events) and "MINION_SUMMONED" in types(events)
    played = next(ev for ev in events if ev["type"] == "CARD_PLAYED")
    assert played["entity_id"] == card.entity_id and played["card_id"] == card.id
    assert len(e.players[first].field) == 1


def test_wrong_turn_and_phase_errors():
    e = make()
    other = 1 - 0
    with pytest.raises(ActionError) as ei:
        e.execute(0, {"type": "end_turn"})
    assert ei.value.code == "WRONG_PHASE"
    finish_mulligan(e)
    waiting = 1 - seat_of_current(e)
    with pytest.raises(ActionError) as ei:
        e.execute(waiting, {"type": "end_turn"})
    assert ei.value.code == "NOT_YOUR_TURN"
    assert other in (0, 1)


def test_not_enough_mana_and_rejection_leaves_state():
    e = make()
    finish_mulligan(e)
    s = seat_of_current(e)
    p = e.players[s]
    e.execute(s, {"type": "play_card", "card_id": p.hand[0].entity_id})
    hand_before, field_before = len(p.hand), len(p.field)
    with pytest.raises(ActionError) as ei:
        e.execute(s, {"type": "play_card", "card_id": p.hand[0].entity_id})
    assert ei.value.code == "NOT_ENOUGH_MANA"
    assert (len(p.hand), len(p.field)) == (hand_before, field_before)


def test_unknown_entity_and_bad_type():
    e = make()
    finish_mulligan(e)
    s = seat_of_current(e)
    with pytest.raises(ActionError) as ei:
        e.execute(s, {"type": "play_card", "card_id": 99999})
    assert ei.value.code == "UNKNOWN_ENTITY"
    with pytest.raises(ActionError) as ei:
        e.execute(s, {"type": "dance"})
    assert ei.value.code == "BAD_MESSAGE"


def test_taunt_attack_flow():
    e = make()
    finish_mulligan(e)
    a = seat_of_current(e)   # plays Raider (no taunt)
    b = 1 - a
    e.execute(a, {"type": "play_card", "card_id": e.players[a].hand[0].entity_id})
    e.execute(a, {"type": "end_turn"})
    # b has 2 mana and Footmen (taunt); play one
    fm = next(c for c in e.players[b].hand if c.id == FOOTMAN)
    e.execute(b, {"type": "play_card", "card_id": fm.entity_id})
    e.execute(b, {"type": "end_turn"})
    raider = e.players[a].field[0]
    hero_b = e.players[b].hero
    with pytest.raises(ActionError) as ei:
        e.execute(a, {"type": "attack", "attacker_id": raider.entity_id,
                      "target_id": hero_b.entity_id})
    assert ei.value.code == "TAUNT_IN_THE_WAY"
    taunt = e.players[b].field[0]
    events = e.execute(a, {"type": "attack", "attacker_id": raider.entity_id,
                           "target_id": taunt.entity_id})
    t = types(events)
    assert t[0] == "ATTACK" and "DAMAGE_DEALT" in t
    dmg = [ev for ev in events if ev["type"] == "DAMAGE_DEALT"]
    assert dmg[0]["amount"] == 2 and dmg[0]["target_id"] == taunt.entity_id
    assert "DEATH" in t  # 2 damage kills... raider takes 1 back (2/1 dies)
    # exhausted: it already attacked or died, either way another attack must fail
    with pytest.raises(ActionError):
        e.execute(a, {"type": "attack", "attacker_id": raider.entity_id,
                      "target_id": taunt.entity_id})


def test_hero_power_and_events():
    e = make()
    finish_mulligan(e)
    s = seat_of_current(e)
    with pytest.raises(ActionError) as ei:
        e.execute(s, {"type": "hero_power"})  # 1 mana on turn 1
    assert ei.value.code == "NOT_ENOUGH_MANA"
    e.execute(s, {"type": "end_turn"})
    e.execute(1 - s, {"type": "end_turn"})
    events = e.execute(s, {"type": "hero_power"})
    assert "HERO_POWER" in types(events)
    with pytest.raises(ActionError) as ei:
        e.execute(s, {"type": "hero_power"})
    assert ei.value.code in ("HERO_POWER_USED", "NOT_ENOUGH_MANA")


def test_same_seed_same_events():
    def run(seed):
        e = make(seed)
        finish_mulligan(e)
        out = []
        for _ in range(4):
            s = seat_of_current(e)
            for c in list(e.players[s].hand):
                if c.is_playable():
                    out.append(e.execute(s, {"type": "play_card", "card_id": c.entity_id}))
            out.append(e.execute(s, {"type": "end_turn"}))
        return out

    assert run(5) == run(5)


def test_turn_events_and_causes():
    e = make()
    finish_mulligan(e)
    s = seat_of_current(e)
    events = e.execute(s, {"type": "end_turn"})
    t = types(events)
    assert t.index("TURN_END") < t.index("TURN_START")
    assert [ev["seq"] for ev in events] == list(range(len(events)))


def test_concede_ends_game():
    e = make()
    finish_mulligan(e)
    s = seat_of_current(e)
    events = e.execute(s, {"type": "concede"})
    assert e.finished and types(events)[-1] == "GAME_OVER"
    with pytest.raises(ActionError) as ei:
        e.execute(s, {"type": "end_turn"})
    assert ei.value.code == "GAME_FINISHED"
