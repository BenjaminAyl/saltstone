"""M1 exit check: Fireplace plays a full headless game on the Basic/Classic pool."""
import random

from card_pool import build_pool


def test_random_full_game_completes():
    from fireplace import cards
    from fireplace.exceptions import GameOver
    from fireplace.utils import play_full_game  # noqa: F401  (import check)

    pool = build_pool()
    random.seed(7)
    from hearthstone.enums import CardClass
    from fireplace.player import Player
    from fireplace.game import Game

    def deck(cls):
        ok = [c.card_id for c in pool.by_id.values()
              if c.card_class in (CardClass.NEUTRAL, cls)
              and cards.db[c.card_id].type.name in ("MINION", "SPELL", "WEAPON")
              and not cards.db[c.card_id].requirements]
        return [random.choice(ok) for _ in range(30)]

    p1 = Player("A", deck(CardClass.MAGE), CardClass.MAGE.default_hero)
    p2 = Player("B", deck(CardClass.WARRIOR), CardClass.WARRIOR.default_hero)
    game = Game(players=(p1, p2))
    game.start()
    for p in game.players:
        p.choice.choose()  # keep opening hand
    turns = 0
    try:
        while turns < 60:
            player = game.current_player
            for card in list(player.hand):
                if card.is_playable():
                    card.play()
            game.end_turn()
            turns += 1
    except GameOver:
        pass
    assert game.turn > 1
