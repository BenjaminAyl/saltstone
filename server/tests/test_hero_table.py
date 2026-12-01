"""The client's class -> hero dbfId table must match what the server derives from card data."""
import json
from pathlib import Path

from decks import PLAYABLE_CLASSES, hero_dbf


def test_client_hero_table_matches_server(pool):
    path = Path(__file__).resolve().parents[2] / "client" / "src" / "decks" / "heroes.json"
    client = json.loads(path.read_text())
    server = {c.name: hero_dbf(c) for c in PLAYABLE_CLASSES}
    assert client == server
