"""Basic/Classic cards behave as they did at release (patch 1.0.0.4944, 2014-03-11)."""
import pytest
from hearthstone.enums import CardClass

from card_pool import build_pool, ensure_ready
from engine import GameEngine

ensure_ready()
from fireplace import cards  # noqa: E402

# id: (cost, atk, health), None where unchanged / not applicable. Release values from the game's own data.
RELEASE_STATS = {
    "CS2_013": (2, None, None),   # Wild Growth
    "CS2_045": (1, None, None),   # Rockbiter Weapon
    "CS2_073": (1, None, None),   # Cold Blood
    "CS2_084": (0, None, None),   # Hunter's Mark
    "CS2_103": (3, None, None),   # Charge
    "CS2_106": (2, None, None),   # Fiery War Axe
    "CS2_108": (1, None, None),   # Execute
    "CS2_188": (None, 2, None),   # Abusive Sergeant
    "CS2_203": (2, None, None),   # Ironbeak Owl
    "CS2_233": (2, None, None),   # Blade Flurry
    "CS2_237": (2, 2, 1),         # Starving Buzzard
    "EX1_005": (3, None, None),   # Big Game Hunter
    "EX1_029": (None, 2, None),   # Leper Gnome
    "EX1_089": (None, None, 2),   # Arcane Golem
    "EX1_095": (5, None, None),   # Gadgetzan Auctioneer
    "EX1_116": (4, None, None),   # Leeroy Jenkins
    "EX1_164": (5, None, None),   # Nourish
    "EX1_166": (None, None, 4),   # Keeper of the Grove
    "EX1_246": (3, None, None),   # Hex
    "EX1_308": (0, None, None),   # Soulfire
    "EX1_538": (2, None, None),   # Unleash the Hounds
    "EX1_544": (1, None, None),   # Flare
    "EX1_565": (2, None, None),   # Flametongue Totem
    "EX1_571": (6, None, None),   # Force of Nature
    "EX1_619": (2, None, None),   # Equality
    "NEW1_012": (1, None, None),  # Mana Wyrm
    "NEW1_019": (None, 3, None),  # Knife Juggler
}


@pytest.mark.parametrize("card_id", RELEASE_STATS)
def test_release_stats(card_id):
    cost, atk, health = RELEASE_STATS[card_id]
    c = cards.db[card_id]
    if cost is not None:
        assert c.cost == cost
    if atk is not None:
        assert c.atk == atk
    if health is not None:
        assert c.health == health


def test_pool_card_costs_match_what_the_server_reports():
    pool = build_pool()
    assert pool.get("EX1_116").cost == 4 and pool.get("CS2_106").cost == 2 and pool.get("EX1_308").cost == 0


# ---- behaviour -------------------------------------------------------------

def game(c1=CardClass.WARRIOR, c2=CardClass.MAGE, seed=1):
    e = GameEngine(["CS2_168"] * 30, c1.default_hero, ["CS2_168"] * 30, c2.default_hero, seed=seed)
    e.start()
    for seat in (0, 1):
        e.execute(seat, {"type": "mulligan", "replace_ids": []})
    return e.game


def refill(game):
    for p in game.players:
        p.max_mana, p.used_mana = 10, 0


def play(player, card_id, **kw):
    refill(player.game)
    card = player.give(card_id)
    card.play(**kw)
    return card


def put(player, card_id):
    """Place a minion on a player's board without playing it (works for the non-active player)."""
    return player.summon(card_id)


def new_turn(game):
    game.end_turn()
    refill(game)


def test_charge_gives_plus_two_attack_and_charge():
    g = game()
    me = g.current_player
    minion = play(me, "CS2_168")            # Murloc Raider 2/1
    assert not minion.can_attack()
    play(me, "CS2_103", target=minion)
    assert minion.atk == 4 and minion.charge
    assert minion.can_attack(me.opponent.hero)  # at release it could attack heroes


def test_blade_flurry_hits_enemy_hero_too():
    g = game()
    me, foe = g.current_player, g.current_player.opponent
    play(me, "CS2_106")                      # Fiery War Axe 3/2
    put(foe, "CS2_168")
    hp = foe.hero.health
    play(me, "CS2_233")
    assert foe.hero.health == hp - 3 and not foe.field and not me.weapon


def test_warsong_commander_charges_small_minions_only():
    g = game()
    me = g.current_player
    play(me, "EX1_084")
    small = play(me, "CS2_168")             # 2 attack
    big = play(me, "CS2_182")               # Chillwind Yeti, 4 attack
    assert small.charge and small.can_attack()
    assert not big.charge and not big.can_attack()


def test_ancient_of_lore_draws_two():
    g = game()
    me = g.current_player
    refill(g)
    card = me.give("NEW1_008")
    before = len(me.hand)
    card.play(choose="NEW1_008a")
    assert len(me.hand) == before - 1 + 2


def test_murloc_effects_reach_enemy_murlocs():
    g = game()
    me, foe = g.current_player, g.current_player.opponent
    enemy = put(foe, "CS2_168")             # Murloc Raider 2/1
    play(me, "EX1_507")                      # Murloc Warleader
    assert (enemy.atk, enemy.health) == (4, 2)  # +2/+1 to ALL other murlocs
    oracle = put(foe, "EX1_508")            # Grimscale Oracle on their side
    assert enemy.atk == 2 + 2 + 1             # Warleader +2 and the Oracle's +1 reach their own Murloc
    assert oracle.atk == 1 + 2               # a 1-attack Oracle plus the Warleader's +2
    seer_target = put(foe, "CS2_168")
    play(me, "EX1_103")                      # Coldlight Seer: +2 Health to all other murlocs
    assert seer_target.health == 1 + 1 + 2


def test_preparation_makes_the_next_spell_cost_three_less():
    g = game()
    me = g.current_player
    play(me, "EX1_145")
    fireball = me.give("CS2_029")
    assert fireball.cost == 1
    fireball.play(target=me.opponent.hero)
    assert me.give("CS2_029").cost == 4


def test_innervate_gives_two_mana():
    g = game()
    me = g.current_player
    me.max_mana, me.used_mana = 3, 0
    me.give("EX1_169").play()
    assert me.mana == 3 - 0 + 2


def test_force_of_nature_treants_charge_and_die():
    g = game()
    me = g.current_player
    play(me, "EX1_571")
    assert len(me.field) == 3
    assert all(t.charge and t.can_attack() for t in me.field)
    g.end_turn()
    assert len(me.field) == 0


def test_master_of_disguise_stealth_lasts():
    g = game()
    me = g.current_player
    ally = play(me, "CS2_168")
    play(me, "NEW1_014", target=ally)
    assert ally.stealthed
    new_turn(g)
    new_turn(g)                              # back to my turn
    assert ally.stealthed


def test_eaglehorn_bow_counts_enemy_secrets():
    g = game(CardClass.HUNTER, CardClass.HUNTER)
    me, foe = g.current_player, g.current_player.opponent
    play(me, "EX1_536")                      # Eaglehorn Bow
    start = me.weapon.durability
    new_turn(g)
    play(foe, "EX1_610")                     # Explosive Trap (their secret)
    new_turn(g)
    me.hero.attack(foe.hero)                 # triggers their trap
    assert me.weapon.durability >= start     # bow gained durability from the enemy secret (then lost 1 attacking)
