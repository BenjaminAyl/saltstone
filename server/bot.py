"""A random bot that picks only from the server's own legal-action list."""
from __future__ import annotations

import random
from typing import Any


def choose_action(legal: dict[str, Any], rng: random.Random) -> dict[str, Any]:
    if legal.get("mulligan"):
        ids = legal["mulligan"]["card_ids"]
        return {"type": "mulligan", "replace_ids": [i for i in ids if rng.random() < 0.3]}
    if legal.get("choice"):
        opts = legal["choice"]["options"]
        return {"type": "choose_option", "option_index": rng.randrange(len(opts))}

    options: list[dict[str, Any]] = []
    for p in legal.get("play", []):
        act: dict[str, Any] = {"type": "play_card", "card_id": p["card_id"]}
        if "positions" in p:
            act["position"] = rng.choice(p["positions"])
        if "choices" in p:
            ch = rng.choice(p["choices"])
            act["choice"] = ch["index"]
            targets = ch["targets"]
        else:
            targets = p["targets"]
        if targets:
            act["target_id"] = rng.choice(targets)
        options.append(act)
    for a in legal.get("attack", []):
        options.append({"type": "attack", "attacker_id": a["attacker_id"],
                        "target_id": rng.choice(a["targets"])})
    hp = legal.get("hero_power")
    if hp:
        act = {"type": "hero_power"}
        if hp["targets"]:
            act["target_id"] = rng.choice(hp["targets"])
        options.append(act)
    if not options or rng.random() < 0.08:
        return {"type": "end_turn"}
    return rng.choice(options)
