"""The pack builder against a local fake host (the real hosts are not needed to test it)."""
import http.server
import json
import sys
import threading
import zipfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import build_pack  # noqa: E402

CARDS = [
    {"id": "CS2_029", "dbfId": 315, "name": "Fireball"},
    {"id": "EX1_116", "dbfId": 559, "name": "Leeroy Jenkins"},
    {"id": "NOT_IN_POOL", "dbfId": 1, "name": "Nope"},
]


class Handler(http.server.BaseHTTPRequestHandler):
    hits: list[str] = []

    def do_GET(self):
        Handler.hits.append(self.path)
        if self.path == "/v1/777/enUS/cards.json":
            body = json.dumps(CARDS).encode()
        elif self.path == "/v1/512x/CS2_029.jpg":
            body = b"jpegbytes"
        else:  # EX1_116 art is missing
            self.send_response(404)
            self.end_headers()
            return
        self.send_response(200)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


@pytest.fixture()
def host():
    Handler.hits = []
    srv = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_port}"
    srv.shutdown()


def run(tmp_path, host, extra=()):
    sunwell = tmp_path / "sunwell"
    sunwell.mkdir(exist_ok=True)
    (sunwell / "base-minion.png").write_bytes(b"png")
    audio = tmp_path / "vo"
    audio.mkdir(exist_ok=True)
    for name in ("VO_CS2_029_Play_01.ogg", "VO_CS2_029_Death_03.ogg", "VO_OTHER_Play_01.ogg", "notes.txt"):
        (audio / name).write_bytes(b"ogg")
    args = build_pack.parse_args([
        "--build", "777", "--data-dir", str(tmp_path / "data"), "--out", str(tmp_path / "pack.zip"),
        "--api", host, "--art-base", host, "--rate", "0", "--sunwell-assets", str(sunwell),
        "--audio-dir", str(audio), *extra,
    ])
    return build_pack.build(args, {"CS2_029": {"dbfId": 315, "cost": 4}, "EX1_116": {"dbfId": 559, "cost": 4}})


def test_builds_a_pack_with_the_documented_layout(tmp_path, host):
    rep = run(tmp_path, host)
    assert rep.counts == {"cards": 2, "art": 1, "frames": 1, "audio": 2}
    assert rep.missing_art == ["EX1_116"]
    with zipfile.ZipFile(tmp_path / "pack.zip") as z:
        names = set(z.namelist())
        assert {"cards.json", "manifest.json", "art/CS2_029.jpg", "frames/base-minion.png",
                "audio/VO_CS2_029_Play_01.ogg", "audio/VO_CS2_029_Death_03.ogg"} <= names
        assert "audio/VO_OTHER_Play_01.ogg" not in names  # not a pool card
        cards = json.loads(z.read("cards.json"))
        assert {c["id"] for c in cards} == {"CS2_029", "EX1_116"}  # filtered to the pool
        assert {c["id"]: c["dbfId"] for c in cards} == {"CS2_029": 315, "EX1_116": 559}
        assert {c["id"]: c["cost"] for c in cards} == {"CS2_029": 4, "EX1_116": 4}  # server values win
        assert z.getinfo("art/CS2_029.jpg").compress_type == zipfile.ZIP_STORED
        manifest = json.loads(z.read("manifest.json"))
        assert manifest["build"] == "777" and manifest["counts"]["cards"] == 2


def test_downloads_are_cached(tmp_path, host):
    run(tmp_path, host)
    first = len(Handler.hits)
    run(tmp_path, host)
    assert Handler.hits[first:] == ["/v1/512x/EX1_116.jpg"]  # only the 404 is asked again; the rest is cached


def test_stages_can_be_run_separately(tmp_path, host):
    run(tmp_path, host, ["--stages", "meta"])
    assert not (tmp_path / "pack.zip").exists()
    rep = run(tmp_path, host, ["--stages", "zip"])
    assert rep.counts["cards"] == 2 and (tmp_path / "pack.zip").exists()
