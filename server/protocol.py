"""Wire protocol helpers. All messages are JSON objects with `v` and `type`."""
from __future__ import annotations

from typing import Any

PROTOCOL_VERSION = 1

CLIENT_ACTIONS = {"mulligan", "play_card", "attack", "hero_power",
                  "choose_option", "end_turn", "concede"}


def error(code: str, message: str, request_id: str | None = None,
          **extra: Any) -> dict[str, Any]:
    msg: dict[str, Any] = {"v": PROTOCOL_VERSION, "type": "error",
                           "code": code, "message": message, **extra}
    if request_id is not None:
        msg["request_id"] = request_id
    return msg
