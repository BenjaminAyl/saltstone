"""FastAPI app: WebSocket endpoint /ws/{room_id}/{player_id}."""
from __future__ import annotations

import json
import os
import random

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from card_pool import build_pool
from protocol import error
from rooms import RoomManager
from starter_decks import STARTERS

app = FastAPI(title="saltstone")
pool = build_pool()
manager = RoomManager(
    pool,
    forfeit_after=float(os.environ.get("SALTSTONE_FORFEIT_SECONDS", "300")),
    seed_source=lambda: random.randrange(2**31),
)


@app.get("/health")
async def health() -> dict[str, object]:
    return {"ok": True, "pool_size": len(pool), "rooms": len(manager.rooms)}


@app.get("/api/starters")
async def starters() -> list[dict[str, str]]:
    """The ready-made decks a player can join with ({"type": "join", "starter": key})."""
    return [{"key": key, "name": name, "class": cls.name} for key, (name, cls, _) in STARTERS.items()]


@app.websocket("/ws/{room_id}/{player_id}")
async def ws_endpoint(ws: WebSocket, room_id: str, player_id: str) -> None:
    await ws.accept()
    seat = await manager.attach(room_id, player_id, ws)
    if seat is None:
        return
    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await ws.send_json(error("BAD_MESSAGE", "Invalid JSON"))
                continue
            await manager.handle(room_id, seat, msg)
    except WebSocketDisconnect:
        pass
    finally:
        await manager.detach(room_id, player_id, ws)
