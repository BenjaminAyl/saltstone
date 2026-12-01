import pytest
from fastapi.testclient import TestClient

import main
from starter_decks import starter_deck_code


@pytest.fixture()
def client():
    main.manager.rooms.clear()
    with TestClient(main.app) as c:
        yield c


def recv_until(ws, kind):
    for _ in range(20):
        m = ws.receive_json()
        if m["type"] == kind:
            return m
    raise AssertionError(f"never saw {kind}")


def start(client, room="r1"):
    a = client.websocket_connect(f"/ws/{room}/alice")
    b = client.websocket_connect(f"/ws/{room}/bob")
    return a, b


def test_full_flow_with_deck_codes_and_starters(client):
    a_ctx, b_ctx = start(client)
    with a_ctx as a, b_ctx as b:
        a.send_json({"type": "join", "v": 1, "deck_code": starter_deck_code(main.pool, "druid")})
        b.send_json({"type": "join", "v": 1, "starter": "warrior"})
        sa = recv_until(a, "snapshot")
        sb = recv_until(b, "snapshot")
        assert sa["state"]["phase"] == sb["state"]["phase"] == "mulligan"
        assert len(sa["state"]["me"]["hand"]) in (3, 4)
        a.send_json({"type": "mulligan", "replace_ids": [], "request_id": "m1"})
        upd = recv_until(a, "update")
        assert upd["request_id"] == "m1"
        b.send_json({"type": "mulligan", "replace_ids": []})
        recv_until(b, "update")
        ua = recv_until(a, "update")
        assert ua["state"]["phase"] == "playing"
        cur = ua["state"]["current_seat"]
        waiter, mover = (b, a) if cur == 0 else (a, b)
        waiter.send_json({"type": "end_turn", "request_id": "x"})
        err = recv_until(waiter, "error")
        assert err["code"] == "NOT_YOUR_TURN" and err["request_id"] == "x"


def test_bad_deck_lists_problems(client):
    a_ctx, _ = start(client, "r2")
    with a_ctx as a:
        a.send_json({"type": "join", "deck_code": "garbage"})
        err = recv_until(a, "error")
        assert err["code"] == "BAD_DECK" and err["problems"][0]["code"] == "BAD_DECK_CODE"


def test_third_player_refused_and_bad_messages(client):
    a_ctx, b_ctx = start(client, "r3")
    with a_ctx as a, b_ctx:  # the second seat just has to be taken
        with client.websocket_connect("/ws/r3/carol") as c:
            assert recv_until(c, "error")["code"] == "ROOM_FULL"
        a.send_text("{not json")
        assert recv_until(a, "error")["code"] == "BAD_MESSAGE"
        a.send_json({"type": "dance"})
        assert recv_until(a, "error")["code"] == "BAD_MESSAGE"
        a.send_json({"type": "ping"})
        assert recv_until(a, "pong")["type"] == "pong"


def test_reconnect_gets_snapshot_and_hidden_info_holds(client):
    a_ctx, b_ctx = start(client, "r4")
    with b_ctx as b:
        with a_ctx as a:
            a.send_json({"type": "join", "starter": "druid"})
            b.send_json({"type": "join", "starter": "warrior"})
            recv_until(a, "snapshot")
        with client.websocket_connect("/ws/r4/alice") as a2:
            snap = recv_until(a2, "snapshot")
            assert "hand" in snap["state"]["me"]
            assert "hand" not in snap["state"]["opponent"]
            assert snap["state"]["opponent"]["hand_count"] > 0


def test_starters_endpoint_lists_every_deck(client):
    from starter_decks import STARTERS

    listed = client.get("/api/starters").json()
    assert [d["key"] for d in listed] == list(STARTERS)
    assert {"key": "zoo", "name": "Zoo Warlock", "class": "WARLOCK"} in listed
