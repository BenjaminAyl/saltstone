"""The client's class -> hero dbfId table must match what the server derives from card data."""
import json
from pathlib import Path

from decks import PLAYABLE_CLASSES
from card_pool import build_pool


def test_client_hero_table_matches_server():
    from fireplace import cards

    build_pool()
    path = Path(__file__).resolve().parents[2] / "client" / "src" / "decks" / "heroes.json"
    client = json.loads(path.read_text())
    server = {c.name: cards.db[c.default_hero].dbf_id for c in PLAYABLE_CLASSES}
    assert client == server
