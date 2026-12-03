"""In-memory rooms: seats, deck submission, match start, reconnects, forfeits."""
from __future__ import annotations

import asyncio
import contextlib
import logging
from dataclasses import dataclass, field
from typing import Any, Protocol

from card_pool import CardPool
from decks import DeckError, decode_deck
from engine import ActionError
from protocol import CLIENT_ACTIONS, PROTOCOL_VERSION, error
from session import GameSession
from starter_decks import STARTERS, starter_card_ids

log = logging.getLogger("saltstone.rooms")


class Connection(Protocol):
    async def send_json(self, data: Any) -> None: ...
    async def close(self, code: int = 1000, reason: str | None = None) -> None: ...


@dataclass
class Seat:
    player_id: str
    name: str
    conn: Connection | None = None
    hero_id: str | None = None
    card_ids: list[str] | None = None
    forfeit_task: asyncio.Task | None = None

    @property
    def ready(self) -> bool:
        return self.card_ids is not None


@dataclass
class Room:
    room_id: str
    seats: list[Seat] = field(default_factory=list)
    session: GameSession | None = None
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def seat_index(self, player_id: str) -> int | None:
        for i, s in enumerate(self.seats):
            if s.player_id == player_id:
                return i
        return None


async def _send_all(room: "Room", updates: dict[int, dict[str, Any]]) -> None:
    """Send per-seat messages concurrently so one slow socket does not delay the other."""
    await asyncio.gather(*(_send(room.seats[i], msg) for i, msg in updates.items()))


async def _send(seat: Seat, msg: dict[str, Any]) -> None:
    if seat.conn is None:
        return
    try:
        await seat.conn.send_json(msg)
    except Exception:  # a dead socket must never break the other seat
        log.info("send to %s failed", seat.player_id)


class RoomManager:
    def __init__(self, pool: CardPool, forfeit_after: float = 300.0,
                 seed_source: Any = None) -> None:
        self.pool = pool
        self.rooms: dict[str, Room] = {}
        self.forfeit_after = forfeit_after
        self._seed_source = seed_source

    # -- connection lifecycle -----------------------------------------
    async def attach(self, room_id: str, player_id: str, conn: Connection) -> int | None:
        """Seat a connection. Returns the seat index, or None if refused."""
        room = self.rooms.setdefault(room_id, Room(room_id))
        async with room.lock:
            idx = room.seat_index(player_id)
            if idx is None:
                if len(room.seats) >= 2:
                    await conn.send_json(error("ROOM_FULL", "This room already has two players"))
                    await conn.close(1008, "room full")
                    return None
                room.seats.append(Seat(player_id, f"Player {len(room.seats) + 1}"))
                idx = len(room.seats) - 1
            seat = room.seats[idx]
            old = seat.conn
            seat.conn = conn
            if seat.forfeit_task:
                seat.forfeit_task.cancel()
                seat.forfeit_task = None
            if old is not None and old is not conn:
                with contextlib.suppress(Exception):
                    await old.close(1000, "replaced by a newer connection")
            if room.session is not None:
                await _send(seat, room.session.snapshot(idx))
            await self._broadcast_room(room)
            return idx

    async def detach(self, room_id: str, player_id: str, conn: Connection) -> None:
        room = self.rooms.get(room_id)
        if room is None:
            return
        async with room.lock:
            idx = room.seat_index(player_id)
            if idx is None or room.seats[idx].conn is not conn:
                return
            seat = room.seats[idx]
            seat.conn = None
            if room.session is not None and not room.session.engine.finished:
                seat.forfeit_task = asyncio.create_task(self._forfeit_later(room, idx))
            elif all(s.conn is None for s in room.seats):
                self.rooms.pop(room_id, None)
            await self._broadcast_room(room)

    async def _forfeit_later(self, room: Room, idx: int) -> None:
        await asyncio.sleep(self.forfeit_after)
        async with room.lock:
            if room.session is None or room.session.engine.finished:
                return
            try:
                updates = room.session.apply(idx, {"type": "concede"})
            except ActionError:
                return
            await _send_all(room, updates)

    # -- messages ------------------------------------------------------
    async def handle(self, room_id: str, seat_idx: int, msg: Any) -> None:
        room = self.rooms.get(room_id)
        if room is None:
            return
        seat = room.seats[seat_idx]
        if not isinstance(msg, dict) or "type" not in msg:
            await _send(seat, error("BAD_MESSAGE", "Messages must be JSON objects with a type"))
            return
        kind = msg["type"]
        rid = msg.get("request_id")
        async with room.lock:
            if kind == "ping":
                await _send(seat, {"v": PROTOCOL_VERSION, "type": "pong"})
            elif kind == "join":
                await self._join(room, seat_idx, msg)
            elif kind == "snapshot":
                if room.session is not None:
                    await _send(seat, room.session.snapshot(seat_idx))
            elif kind in CLIENT_ACTIONS:
                await self._action(room, seat_idx, msg, rid)
            else:
                await _send(seat, error("BAD_MESSAGE", f"Unknown message type: {kind!r}", rid))

    async def _join(self, room: Room, idx: int, msg: dict[str, Any]) -> None:
        seat = room.seats[idx]
        if msg.get("v", PROTOCOL_VERSION) != PROTOCOL_VERSION:
            await _send(seat, error("BAD_VERSION", f"Server speaks protocol v{PROTOCOL_VERSION}"))
            return
        if room.session is not None:
            await _send(seat, error("ALREADY_STARTED", "The match has already started"))
            return
        try:
            if msg.get("starter") in STARTERS:
                key = msg["starter"]
                seat.hero_id = STARTERS[key][1].default_hero
                seat.card_ids = starter_card_ids(self.pool, key)
            else:
                parsed = decode_deck(self.pool, msg.get("deck_code", ""))
                seat.hero_id, seat.card_ids = parsed.hero_id, parsed.card_ids
        except DeckError as exc:
            await _send(seat, error("BAD_DECK", str(exc),
                                    problems=[p.as_dict() for p in exc.problems]))
            return
        name = msg.get("name")
        if isinstance(name, str) and name.strip():
            seat.name = name.strip()[:24]
        if len(room.seats) == 2 and all(s.ready for s in room.seats):
            a, b = room.seats
            seed = self._seed_source() if self._seed_source else None
            room.session = GameSession(a.card_ids, a.hero_id, b.card_ids, b.hero_id,
                                       names=(a.name, b.name), seed=seed)
            await self._broadcast_room(room)
            for i, s in enumerate(room.seats):
                await _send(s, room.session.snapshot(i))
        else:
            await self._broadcast_room(room)

    async def _action(self, room: Room, idx: int, msg: dict[str, Any], rid: Any) -> None:
        seat = room.seats[idx]
        if room.session is None:
            await _send(seat, error("NOT_STARTED", "The match has not started", rid))
            return
        try:
            updates = room.session.apply(idx, msg)
        except ActionError as exc:
            await _send(seat, error(exc.code, exc.message, rid))
            return
        await _send_all(room, updates)

    async def _broadcast_room(self, room: Room) -> None:
        phase = room.session.engine.phase if room.session else "lobby"
        players = [{"name": p.name, "ready": p.ready, "connected": p.conn is not None} for p in room.seats]
        await _send_all(room, {
            i: {"v": PROTOCOL_VERSION, "type": "room", "room_id": room.room_id,
                "seat": i, "phase": phase, "players": players}
            for i in range(len(room.seats))
        })
