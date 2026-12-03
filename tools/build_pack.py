#!/usr/bin/env python3
"""Build a local asset pack (.zip) for the saltstone client.

Everything this produces is copyrighted third-party material. It is written only
into the gitignored data/ folder and is never committed or served by the game server.

Stages (each can be re-run; downloads are cached under data/cache):
  meta    cards.json from HearthstoneJSON, filtered to the server's card pool (the 2014
          release pool). dbfId, cost and stats come from the server, so the deck builder
          shows release values and old builds work too; text and art come from the build.
  art     card art for those cards from HearthSim's art host (optional)
  frames  Sunwell's frame textures (copied from node_modules) + fonts you supply (optional)
  audio   voice lines you already extracted yourself (optional; there is no open source)
  zip     assemble data/pack.zip with a manifest

Examples:
  python tools/build_pack.py --stages meta,zip
  python tools/build_pack.py --build 36393 --fonts ~/fonts --audio-dir ~/vo

Card text and art come from the build you choose; stats shown in play always come from
the server (the 2014 release rules). A release-era build (e.g. --build 4944) would show
matching card text if HearthstoneJSON still serves it.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
USER_AGENT = "saltstone-pack-builder/0.1"
DEFAULT_API = "https://api.hearthstonejson.com"
DEFAULT_ART = "https://art.hearthstonejson.com"
ALL_STAGES = ["meta", "art", "frames", "audio", "zip"]
STORED = {".jpg", ".jpeg", ".png", ".ogg"}
AUDIO_RE = re.compile(r"^VO_([A-Za-z0-9_]+?)_(Play|Attack|Death)_\d+\.ogg$", re.I)


@dataclass
class Report:
    missing_art: list[str] = field(default_factory=list)
    counts: dict[str, int] = field(default_factory=lambda: {"cards": 0, "art": 0, "frames": 0, "audio": 0})
    notes: list[str] = field(default_factory=list)


class Fetcher:
    """Polite cached downloader: identifies itself, rate-limits, retries, never re-fetches."""

    def __init__(self, cache: Path, rate: float = 0.15, retries: int = 3) -> None:
        self.cache, self.rate, self.retries = cache, rate, retries
        self._last = 0.0
        cache.mkdir(parents=True, exist_ok=True)

    def get(self, url: str) -> bytes | None:
        path = self.cache / (hashlib.sha256(url.encode()).hexdigest()[:24] + "_" + url.rsplit("/", 1)[-1])
        if path.exists():
            return path.read_bytes()
        for attempt in range(self.retries):
            wait = self.rate - (time.monotonic() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=30) as resp:
                    data = resp.read()
                path.write_bytes(data)
                return data
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    return None
                if e.code < 500 and e.code != 429:
                    raise
            except (urllib.error.URLError, TimeoutError):
                pass
            time.sleep(1.5 * (attempt + 1))
        raise RuntimeError(f"giving up on {url}")


def stage_meta(fetcher: Fetcher, api: str, build: str, pool: dict[str, dict], out: Path, rep: Report) -> list[dict]:
    """`pool` maps card id -> fields the server owns (dbfId, cost, stats); they win over the build's."""
    raw = fetcher.get(f"{api}/v1/{build}/enUS/cards.json")
    if raw is None:
        raise SystemExit(f"cards.json not found for build {build!r}")
    cards = []
    for c in json.loads(raw):
        if c.get("id") in pool:
            cards.append({**c, **pool[c["id"]]})
    missing = sorted(set(pool) - {c["id"] for c in cards})
    if missing:
        rep.notes.append(f"{len(missing)} pool cards are missing from build {build}: {missing[:8]}")
    out.mkdir(parents=True, exist_ok=True)
    (out / "cards.json").write_text(json.dumps(cards, separators=(",", ":")))
    rep.counts["cards"] = len(cards)
    return cards


def stage_art(fetcher: Fetcher, base: str, size: str, cards: list[dict], out: Path, rep: Report) -> None:
    (out / "art").mkdir(parents=True, exist_ok=True)
    for c in cards:
        data = fetcher.get(f"{base}/v1/{size}/{c['id']}.jpg")
        if data is None:
            rep.missing_art.append(c["id"])
            continue
        (out / "art" / f"{c['id']}.jpg").write_bytes(data)
        rep.counts["art"] += 1


def stage_frames(sunwell_assets: Path, fonts: Path | None, out: Path, rep: Report) -> None:
    dest = out / "frames"
    dest.mkdir(parents=True, exist_ok=True)
    if sunwell_assets.is_dir():
        for f in sunwell_assets.glob("*.png"):
            shutil.copy2(f, dest / f.name)
            rep.counts["frames"] += 1
    else:
        rep.notes.append(f"Sunwell textures not found at {sunwell_assets} (run `npm install` in client/)")
    if fonts and fonts.is_dir():
        for f in [*fonts.glob("*.ttf"), *fonts.glob("*.otf")]:
            shutil.copy2(f, dest / f.name)  # file name = font family, e.g. Belwe.ttf
            rep.counts["frames"] += 1
    else:
        rep.notes.append("No fonts supplied (--fonts DIR with Belwe.ttf and 'Franklin Gothic.ttf'): "
                         "composited card text will use a fallback font")


def stage_audio(audio_dir: Path | None, cards: list[dict], out: Path, rep: Report) -> None:
    if not audio_dir or not audio_dir.is_dir():
        rep.notes.append("No audio: pass --audio-dir with VO_{CARD}_{Play|Attack|Death}_NN.ogg files you extracted")
        return
    wanted = {c["id"] for c in cards}
    dest = out / "audio"
    dest.mkdir(parents=True, exist_ok=True)
    for f in sorted(audio_dir.rglob("*.ogg")):
        m = AUDIO_RE.match(f.name)
        if m and m.group(1) in wanted:
            shutil.copy2(f, dest / f.name)
            rep.counts["audio"] += 1


def stage_zip(out: Path, zip_path: Path, build: str, rep: Report) -> None:
    manifest = {"version": 1, "build": build, "createdAt": int(time.time()), "counts": rep.counts}
    (out / "manifest.json").write_text(json.dumps(manifest))
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(out.rglob("*")):
            if f.is_file():
                # jpg/png/ogg are already compressed: store them instead of deflating again
                kind = zipfile.ZIP_STORED if f.suffix.lower() in STORED else zipfile.ZIP_DEFLATED
                z.write(f, f.relative_to(out).as_posix(), compress_type=kind)


def build(args: argparse.Namespace, pool: dict[str, dict]) -> Report:
    rep = Report()
    data = Path(args.data_dir)
    stage_dir = data / "pack"
    fetcher = Fetcher(data / "cache", rate=args.rate)
    stages = [s for s in ALL_STAGES if s in args.stages]

    cards: list[dict] = []
    cards_path = stage_dir / "cards.json"
    if "meta" in stages:
        cards = stage_meta(fetcher, args.api, args.build, pool, stage_dir, rep)
    elif cards_path.exists():
        cards = json.loads(cards_path.read_text())
        rep.counts["cards"] = len(cards)
    if "art" in stages:
        stage_art(fetcher, args.art_base, args.art_size, cards, stage_dir, rep)
    if "frames" in stages:
        stage_frames(Path(args.sunwell_assets), Path(args.fonts) if args.fonts else None, stage_dir, rep)
    if "audio" in stages:
        stage_audio(Path(args.audio_dir) if args.audio_dir else None, cards, stage_dir, rep)
    if "zip" in stages:
        stage_zip(stage_dir, Path(args.out), args.build, rep)
    return rep


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--stages", type=lambda s: s.split(","), default=ALL_STAGES)
    p.add_argument("--build", default="latest", help="HearthstoneJSON build number or 'latest'")
    p.add_argument("--data-dir", default=str(ROOT / "data"))
    p.add_argument("--out", default=str(ROOT / "data" / "pack.zip"))
    p.add_argument("--api", default=DEFAULT_API)
    p.add_argument("--art-base", default=DEFAULT_ART)
    p.add_argument("--art-size", default="512x", help="512x, 256x or orig")
    p.add_argument("--sunwell-assets", default=str(ROOT / "client" / "node_modules" / "sunwell" / "dist" / "assets"))
    p.add_argument("--fonts", help="folder with font files named after their family")
    p.add_argument("--audio-dir", help="folder of already-extracted voice lines")
    p.add_argument("--rate", type=float, default=0.15, help="minimum seconds between requests")
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    args = parse_args(argv)
    sys.path.insert(0, str(ROOT / "server"))
    from card_pool import build_pool  # needs the engine: python tools/setup_engine.py

    from fireplace import cards

    pool = build_pool()  # also applies the 2014 release data
    server_fields: dict[str, dict] = {}
    for c in pool.by_id.values():
        data = cards.db[c.card_id]
        fields = {"dbfId": c.dbf_id, "cost": c.cost}
        if data.type.name == "MINION":
            fields.update(attack=data.atk, health=data.health)
        elif data.type.name == "WEAPON":
            fields.update(attack=data.atk, durability=data.durability)
        server_fields[c.card_id] = fields
    rep = build(args, server_fields)
    print(f"pack: {rep.counts}")
    if rep.missing_art:
        print(f"  {len(rep.missing_art)} cards had no art (text fallback will be used)")
    for n in rep.notes:
        print("  note:", n)
    if "zip" in args.stages:
        print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
