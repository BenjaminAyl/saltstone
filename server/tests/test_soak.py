"""Soak: random legal play across the starter decks; replay must be identical."""
import json
import os
import random

import pytest

from bot import choose_action
from card_pool import build_pool
from engine import ActionError, GameEngine
from serializer import serialize_state
from session import GameSession
from starter_decks import STARTERS, starter_card_ids

POOL = build_pool()
GAMES = int(os.environ.get("SOAK_GAMES", "12"))
MAX_ACTIONS = 600


def decks():
    d = {k: (STARTERS[k][1].default_hero, starter_card_ids(POOL, k)) for k in STARTERS}
    return d["druid"], d["warrior"]


def play_game(seed: int):
    (h1, c1), (h2, c2) = decks()
    if seed % 2:
        (h1, c1), (h2, c2) = (h2, c2), (h1, c1)
    s = GameSession(c1, h1, c2, h2, seed=seed)
    rng = random.Random(seed)
    log = []
    for _ in range(MAX_ACTIONS):
        if s.engine.finished:
            break
        # whoever has something legal to do (both during mulligan)
        order = [0, 1]
        rng.shuffle(order)
        for seat in order:
            legal = s.snapshot(seat)["legal"]
            if not (legal["mulligan"] or legal["choice"] or legal["end_turn"]):
                continue
            action = choose_action(legal, rng)
            try:
                s.apply(seat, action)
            except ActionError as exc:  # legal list lied: a real bug
                pytest.fail(f"seed {seed}: legal action rejected {action} -> {exc.code}: {exc.message}")
            log.append((seat, action))
            break
        else:
            pytest.fail(f"seed {seed}: nobody can act")
    return s, log, (h1, c1, h2, c2)


def snapshot_json(engine):
    return json.dumps([serialize_state(engine, 0), serialize_state(engine, 1)], sort_keys=True)


@pytest.mark.parametrize("seed", range(GAMES))
def test_random_game_is_legal_and_replayable(seed):
    s, log, (h1, c1, h2, c2) = play_game(seed)
    assert s.engine.turn_count if hasattr(s.engine, "turn_count") else True
    replay = GameEngine(c1, h1, c2, h2, seed=seed, names=("Player 1", "Player 2"))
    replay.start()
    for seat, action in log:
        replay.execute(seat, action)
    assert snapshot_json(replay) == snapshot_json(s.engine)
