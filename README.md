# saltstone

A private, non-commercial Classic-era card game web client for playing with friends.
Python rules server (FastAPI + a Fireplace engine) and a React/TypeScript client.

**This repository contains no copyrighted art, audio, fonts or card databases.**
Everything of that kind is fetched locally into the gitignored `data/` and `assets/`
folders, and each player loads their own asset pack in the browser.

## Quick start

```bash
git clone -b initial-scaffold https://github.com/BenjaminAyl/saltstone.git
cd saltstone
./boot.sh
```

That checks you have Python 3.11+ and Node 18+, installs everything (including the game engine
and its card data), and starts the game at http://localhost:5173. It is safe to re-run.
Open it in two tabs and join the same room. The lobby has 13 Classic-era decks to pick from
(Zoo, Handlock, Miracle Rogue, Backspace Rogue, Shockadin, Freeze Mage and more, listed in
`server/starter_decks.py`), or paste any deck code. Options: `--lan` (let friends on your network
join), `--pack` (also build the asset pack with art), `--no-run` (set up only). On Windows, run
it inside WSL.

The rest of this file is the manual version of the same steps.

## Server

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r server/requirements.txt
python tools/setup_engine.py      # clones the engine + real card data into data/
cd server && python -m pytest -q  # 41 tests, includes a seeded random-play soak
uvicorn main:app --reload         # WebSocket: /ws/{room_id}/{player_id}
```

More soak games: `SOAK_GAMES=300 python -m pytest tests/test_soak.py`.

Join a room by sending `{"type": "join", "deck_code": "<deck code>"}`
or `{"type": "join", "starter": "druid" | "warrior"}`.

## 2014 rules

The server plays Basic and Classic as the game shipped (patch 1.0.0.4944, 2014-03-11):
`server/release_2014.json` holds the release card pool (378 cards, including release-era
Classic cards that are Hall of Fame today) and the release cost/stat/keyword of every card
that has changed since. `server/classic2014.py` applies it and reverts the behaviour changes
(Charge, Blade Flurry, Warsong Commander, Ancient of Lore, the Murloc auras, Preparation,
Innervate, Force of Nature, Master of Disguise, Eaglehorn Bow). Each revert has a test.
Your own tweaks go in `OVERRIDES` in `server/card_pool.py`.

To regenerate the data from the game's own release-day card definitions:

```bash
git clone --filter=blob:none --no-checkout https://github.com/HearthSim/hsdata
git -C hsdata show f6a0f10:CardDefs.xml > release.xml
python tools/diff_release.py --release-xml release.xml
```

Not restored: secrets that trigger "when" instead of "after" the minion is played (Snipe,
Mirror Entity, Repentance), Holy Wrath and Shield Slam ignoring spell damage, the wider
targeting of Bestial Wrath and Misdirection, and Adrenaline Rush, which the engine's card
data no longer contains.

## Client

```bash
cd client
npm install            # canvas is stubbed (sunwell only needs it in Node)
npm run dev            # http://localhost:5173, proxies /ws to the server on :8000
npm test               # unit tests (asset layer, event player, step handler)
npm run e2e            # Playwright: two browsers play through the real server
```

Without an asset pack the game uses styled text cards. An imported pack (a `.zip`
with `cards.json`, `art/`, `frames/`, `audio/`) is stored in the browser's IndexedDB.
Space skips animations. Cards can be clicked or dragged; dragging from an attacker or
a targeted card draws the targeting arrow.

## Docker

```bash
docker compose up --build        # http://localhost:8080
```

`server/Dockerfile` bundles the engine and the real card data it fetches at build time, so keep
that image private (never push it to a public registry). `client/Dockerfile` builds the app and
serves it with nginx, which also proxies `/ws/` (WebSocket) and `/health` to the server, so
players only need the one port. To run the browser tests against a running stack:
`E2E_BASE_URL=http://localhost:8080 npm run e2e`.

## Layout

- `server/` rules, protocol, rooms, serialization, tests
- `client/` React + TypeScript UI, including the deck builder (`src/decks/`)
- `tools/` `setup_engine.py` (engine + card data) and `build_pack.py` (asset pack zip)

## Asset pack

```bash
python tools/build_pack.py --stages meta,art,frames,zip   # writes data/pack.zip
python tools/build_pack.py --fonts ~/fonts --audio-dir ~/vo   # optional fonts and voice lines
```

Then drop `data/pack.zip` into the import window in the client. Voice lines have no
open source: extract them yourself and point `--audio-dir` at them. Sunwell's frame
textures come from the local `client/node_modules/sunwell` install.
