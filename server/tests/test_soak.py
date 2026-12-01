"""Soak: a random bot plays only moves from the server's legal list; replay must be identical.

Two deck sources: pairs of the ready-made starter decks, and random legal decks from the whole release pool.
Raise the game counts with SOAK_GAMES / SOAK_DECK_GAMES.
"""
import json
import os
import random

import pytest
from hearthstone.enums import CardClass

from bot import choose_action
from card_pool import build_pool
from decks import PLAYABLE_CLASSES
from engine import ActionError, GameEngine
from serializer import serialize_state
from session import GameSession
from starter_decks import STARTERS, starter_card_ids

POOL = build_pool()
GAMES = int(os.environ.get("SOAK_GAMES", "12"))
DECK_GAMES = int(os.environ.get("SOAK_DECK_GAMES", "10"))
MAX_ACTIONS = 600


def starter_decks(seed):
    """A random pairing of the ready-made decks (seed 0 is always the original druid vs warrior)."""
    keys = ("druid", "warrior") if seed == 0 else random.Random(seed).sample(sorted(STARTERS), 2)
    (h1, d1), (h2, d2) = ((STARTERS[k][1].default_hero, starter_card_ids(POOL, k)) for k in keys)
    return h1, d1, h2, d2


def random_deck(rng, card_class):
    legal = [c for c in POOL.by_id.values() if c.card_class in (CardClass.NEUTRAL, card_class)]
    deck, counts = [], {}
    while len(deck) < 30:
        c = rng.choice(legal)
        if counts.get(c.card_id, 0) < c.max_copies:
            counts[c.card_id] = counts.get(c.card_id, 0) + 1
            deck.append(c.card_id)
    return deck


def random_pool_decks(seed):
    rng = random.Random(1000 + seed)
    c1, c2 = rng.choice(PLAYABLE_CLASSES), rng.choice(PLAYABLE_CLASSES)
    return c1.default_hero, random_deck(rng, c1), c2.default_hero, random_deck(rng, c2)


def run_bot_game(h1, d1, h2, d2, seed):
    """Play a full game with the bot; any rejected 'legal' move fails the test."""
    s = GameSession(d1, h1, d2, h2, seed=seed)
    rng = random.Random(seed)
    log = []
    for _ in range(MAX_ACTIONS):
        if s.engine.finished:
            break
        order = [0, 1]
        rng.shuffle(order)
        for seat in order:  # whoever has something legal to do (both, during the mulligan)
            legal = s.snapshot(seat)["legal"]
            if not (legal["mulligan"] or legal["choice"] or legal["end_turn"]):
                continue
            action = choose_action(legal, rng)
            try:
                s.apply(seat, action)
            except ActionError as exc:  # the legal list lied: a real bug
                pytest.fail(f"seed {seed}: legal action rejected {action} -> {exc.code}: {exc.message}")
            log.append((seat, action))
            break
        else:
            pytest.fail(f"seed {seed}: nobody can act")
    return s, log


def snapshot_json(engine):
    return json.dumps([serialize_state(engine, 0), serialize_state(engine, 1)], sort_keys=True)


def assert_replays(h1, d1, h2, d2, seed, session, log):
    replay = GameEngine(d1, h1, d2, h2, seed=seed, names=("Player 1", "Player 2"))
    replay.start()
    for seat, action in log:
        replay.execute(seat, action)
    assert snapshot_json(replay) == snapshot_json(session.engine)


CASES = [("starter", s) for s in range(GAMES)] + [("pool", s) for s in range(DECK_GAMES)]


@pytest.mark.parametrize("source,seed", CASES, ids=[f"{src}-{s}" for src, s in CASES])
def test_bot_games_are_legal_and_replayable(source, seed):
    decks = starter_decks(seed) if source == "starter" else random_pool_decks(seed)
    session, log = run_bot_game(*decks, seed)
    assert_replays(*decks, seed, session, log)
