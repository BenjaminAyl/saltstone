#!/usr/bin/env python3
"""Generate server/release_2014.json: the card pool and gameplay tags as of release.

Compares the game's card definitions at launch (patch 1.0.0.4944, 2014-03-11) with the
definitions the server runs on today, and records:

  pool   card IDs that were collectible Basic/Classic cards at release
  tags   for every Basic/Classic entity (cards, tokens, enchantments), the *release*
         value of each gameplay tag (cost, attack, health, durability, keywords) that
         differs from today's

The release file is third-party data and is not committed; only the derived JSON is.

  git clone --filter=blob:none --no-checkout https://github.com/HearthSim/hsdata
  git -C hsdata show f6a0f10:CardDefs.xml > release.xml
  python tools/diff_release.py --release-xml release.xml
"""
from __future__ import annotations

import argparse
import json
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = "HearthSim/hsdata f6a0f10 (patch 1.0.0.4944, 2014-03-11)"

# enumID -> GameTag name, for tags that change how a card plays
GAMEPLAY = {
    48: "COST", 47: "ATK", 45: "HEALTH", 187: "DURABILITY",
    197: "CHARGE", 190: "TAUNT", 189: "WINDFURY", 194: "DIVINE_SHIELD",
    191: "STEALTH", 363: "POISONOUS",
}
COLLECTIBLE, CARD_SET, CARD_TYPE = 321, 183, 202
BASIC, CLASSIC = 2, 3
PLAYABLE_TYPES = {4, 5, 7}  # minion, spell, weapon
TOKEN_TYPES = {4, 6, 7}     # minion, enchantment, weapon: UI-only choice cards are skipped


def load(path: Path) -> dict[str, dict[int, int]]:
    out: dict[str, dict[int, int]] = {}
    for _, el in ET.iterparse(path, events=("end",)):
        if el.tag != "Entity":
            continue  # never clear child elements before their Entity ends
        tags: dict[int, int] = {}
        for t in el.findall("Tag"):
            if t.get("type") != "LocString" and t.get("value") is not None:
                try:
                    tags[int(t.get("enumID"))] = int(t.get("value"))
                except ValueError:
                    pass
        out[el.get("CardID")] = tags
        el.clear()
    return out


def build(release: dict, current: dict) -> dict:
    pool = sorted(
        cid for cid, t in release.items()
        if t.get(COLLECTIBLE) == 1 and t.get(CARD_SET) in (BASIC, CLASSIC)
        and t.get(CARD_TYPE) in PLAYABLE_TYPES and cid in current
    )
    missing = sorted(
        cid for cid, t in release.items()
        if t.get(COLLECTIBLE) == 1 and t.get(CARD_SET) in (BASIC, CLASSIC)
        and t.get(CARD_TYPE) in PLAYABLE_TYPES and cid not in current
    )
    in_pool = set(pool)
    changes: dict[str, dict[str, int]] = {}
    for cid, r in release.items():
        if cid not in current or r.get(CARD_SET) not in (BASIC, CLASSIC):
            continue
        if cid not in in_pool and r.get(CARD_TYPE) not in TOKEN_TYPES:
            continue
        c = current[cid]
        diff = {
            name: r.get(tag, 0)  # an absent tag means 0 / false at release
            for tag, name in GAMEPLAY.items()
            if r.get(tag, 0) != c.get(tag, 0) and (cid in in_pool or name != "COST")
        }
        if diff:
            changes[cid] = dict(sorted(diff.items()))
    return {"source": SOURCE, "pool": pool, "missing_from_current_data": missing,
            "tags": dict(sorted(changes.items()))}


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--release-xml", required=True, type=Path)
    p.add_argument("--current-xml", type=Path,
                   default=ROOT / "data" / "fireplace" / "fireplace" / "cards" / "CardDefs.xml")
    p.add_argument("--out", type=Path, default=ROOT / "server" / "release_2014.json")
    args = p.parse_args()
    result = build(load(args.release_xml), load(args.current_xml))
    args.out.write_text(json.dumps(result, indent=1) + "\n")
    print(f"pool {len(result['pool'])} cards, {len(result['tags'])} entities with changed tags, "
          f"missing from current data: {result['missing_from_current_data']}")


if __name__ == "__main__":
    main()
