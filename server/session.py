"""GameSession: one match's lifecycle, sequencing and per-seat messages."""
from __future__ import annotations

from typing import Any

from engine import GameEngine
from protocol import PROTOCOL_VERSION
from serializer import legal_actions, redact_events, serialize_state


class GameSession:
    def __init__(self, deck1: list[str], hero1: str, deck2: list[str], hero2: str,
                 names: tuple[str, str] = ("Player 1", "Player 2"),
                 seed: int | None = None) -> None:
        self.engine = GameEngine(deck1, hero1, deck2, hero2, seed=seed, names=names)
        self.seq = 0
        # last reply per seat, for resent requests (a client only ever retries its latest one)
        self._last_reply: dict[int, tuple[str, dict[str, Any]]] = {}
        self.engine.start()

    # -- messages ------------------------------------------------------
    def snapshot(self, seat: int) -> dict[str, Any]:
        return {"v": PROTOCOL_VERSION, "type": "snapshot", "seq": self.seq,
                "state": serialize_state(self.engine, seat),
                "legal": legal_actions(self.engine, seat)}

    def _update(self, seat: int, events: list[dict[str, Any]],
                request_id: str | None) -> dict[str, Any]:
        msg: dict[str, Any] = {
            "v": PROTOCOL_VERSION, "type": "update", "seq": self.seq,
            "state": serialize_state(self.engine, seat),
            "events": redact_events(self.engine, events, seat),
            "legal": legal_actions(self.engine, seat),
        }
        if request_id is not None:
            msg["request_id"] = request_id
        return msg

    # -- actions -------------------------------------------------------
    def apply(self, seat: int, action: dict[str, Any]) -> dict[int, dict[str, Any]]:
        """Run one action. Returns {seat: update message} for both seats.

        Resending the seat's latest request_id does not run it again: the original
        reply is returned to that seat only.
        """
        request_id = action.get("request_id")
        last = self._last_reply.get(seat)
        if request_id is not None and last is not None and last[0] == request_id:
            return {seat: last[1]}
        events = self.engine.execute(seat, action)  # raises ActionError, no state change
        self.seq += 1
        updates = {s: self._update(s, events, request_id if s == seat else None)
                   for s in (0, 1)}
        if request_id is not None:
            self._last_reply[seat] = (request_id, updates[seat])
        return updates
