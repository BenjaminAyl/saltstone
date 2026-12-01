# saltstone

A private, non-commercial Classic-era card game web client for playing with friends.
Python rules server (FastAPI + a Fireplace engine) and a React/TypeScript client.

**This repository contains no copyrighted art, audio, fonts or card databases.**
Everything of that kind is fetched locally into the gitignored `data/` and `assets/`
folders, and each player loads their own asset pack in the browser.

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
