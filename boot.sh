#!/usr/bin/env bash
# One command to set up saltstone and start it.
#
#   ./boot.sh              set everything up (safe to re-run), then start the game
#   ./boot.sh --no-run     set up only
#   ./boot.sh --lan        start so friends on your network can join (prints your address)
#   ./boot.sh --pack       also build the asset pack (art, frames) into data/pack.zip
#
# Needs: git, Python 3.11+, Node 18+. On Windows, run it inside WSL.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
ROOT="$PWD"
RUN=1 LAN=0 PACK=0
for arg in "$@"; do
  case "$arg" in
    --no-run) RUN=0 ;;
    --lan)    LAN=1 ;;
    --pack)   PACK=1 ;;
    -h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done

say()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok()   { printf '    \033[32m✓\033[0m %s\n' "$*"; }
die()  { printf '\n\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }

# ---- prerequisites ---------------------------------------------------------------------
say "Checking prerequisites"
command -v git >/dev/null || die "git is not installed."

PY=""
for cand in python3.13 python3.12 python3.11 python3 python; do
  if command -v "$cand" >/dev/null 2>&1 \
     && "$cand" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null; then
    PY="$cand"; break
  fi
done
[ -n "$PY" ] || die "Python 3.11 or newer is required (https://www.python.org/downloads/ or: brew install python)."
ok "Python: $($PY --version)"

command -v node >/dev/null || die "Node.js 18 or newer is required (https://nodejs.org/ or: brew install node)."
node -e 'process.exit(parseInt(process.versions.node) >= 18 ? 0 : 1)' || die "Node 18+ is required, found $(node --version)."
command -v npm >/dev/null || die "npm is missing (it normally comes with Node)."
ok "Node: $(node --version)"

# ---- server ----------------------------------------------------------------------------
say "Setting up the server"
if [ ! -x .venv/bin/python ]; then
  "$PY" -m venv .venv
  ok "created .venv"
fi
VPY="$ROOT/.venv/bin/python"
"$VPY" -m pip install --quiet --upgrade pip
"$VPY" -m pip install --quiet -r server/requirements.txt
ok "Python dependencies installed"

ENGINE_XML="data/fireplace/fireplace/cards/CardDefs.xml"
if "$VPY" -c 'import fireplace' >/dev/null 2>&1 && [ -f "$ENGINE_XML" ] && [ "$(wc -c < "$ENGINE_XML")" -gt 1000000 ]; then
  ok "game engine and card data already installed"
else
  say "Installing the game engine and its card data (a few minutes the first time)"
  "$VPY" tools/setup_engine.py
fi

say "Checking the rules engine"
(cd server && "$VPY" - <<'PY'
import warnings
warnings.filterwarnings("ignore")
from card_pool import build_pool
pool = build_pool()
assert len(pool) == 378, f"expected the 378-card release pool, got {len(pool)}"
assert pool.get("EX1_116").cost == 4, "2014 release rules were not applied"
print(f"    \033[32m✓\033[0m card pool: {len(pool)} cards, 2014 release rules active")
PY
)

# ---- client ----------------------------------------------------------------------------
say "Setting up the client"
(cd client && npm install --no-audit --no-fund --loglevel=error)
ok "client dependencies installed"

# ---- asset pack (optional) -------------------------------------------------------------
if [ "$PACK" = 1 ]; then
  say "Building the asset pack (needs internet access to HearthstoneJSON)"
  "$VPY" tools/build_pack.py && ok "pack written to data/pack.zip: drop it into the import window in the game"
else
  ok "skipping the asset pack (text cards work without it; run ./boot.sh --pack later for art)"
fi

if [ "$RUN" = 0 ]; then
  say "Setup complete. Start the game any time with:  ./boot.sh"
  exit 0
fi

# ---- run -------------------------------------------------------------------------------
HOST_ARGS=() VITE_ARGS=()
ADDR="localhost"
if [ "$LAN" = 1 ]; then
  HOST_ARGS=(--host 0.0.0.0)
  VITE_ARGS=(--host)
  ADDR="$( (hostname -I 2>/dev/null | awk '{print $1}') || true)"
  [ -n "$ADDR" ] || ADDR="$( (ipconfig getifaddr en0 2>/dev/null) || true)"
  [ -n "$ADDR" ] || ADDR="<your-ip>"
fi

port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
for p in 8000 5173; do
  if port_busy "$p"; then die "port $p is already in use. Stop whatever is using it and run ./boot.sh again."; fi
done

say "Starting saltstone"
PIDS=()
cleanup() { trap - EXIT INT TERM; for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; wait 2>/dev/null || true; }
trap cleanup EXIT INT TERM

(cd server && exec "$VPY" -m uvicorn main:app --port 8000 ${HOST_ARGS[@]+"${HOST_ARGS[@]}"} --log-level warning) &
PIDS+=($!)
(cd client && exec npm run dev --silent -- ${VITE_ARGS[@]+"${VITE_ARGS[@]}"}) &
PIDS+=($!)

for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:8000/health" >/dev/null 2>&1 && port_busy 5173; then break; fi
  sleep 1
done
curl -fsS "http://127.0.0.1:8000/health" >/dev/null 2>&1 || die "the server did not start (see the messages above)."

printf '\n\033[1;32mReady.\033[0m  Open  \033[1mhttp://%s:5173\033[0m\n' "$ADDR"
echo "  - Open it in two tabs (each tab is its own player) and join the same room name."
echo "  - Click \"Play without assets\" to use text cards, or import data/pack.zip for art."
[ "$LAN" = 1 ] && echo "  - Friends on your network: send them http://$ADDR:5173"
echo "  - Press Ctrl-C to stop."

# stay up until Ctrl-C, or until either process dies (portable: macOS ships Bash 3.2, which has no `wait -n`)
while kill -0 "${PIDS[0]}" 2>/dev/null && kill -0 "${PIDS[1]}" 2>/dev/null; do sleep 1; done
echo "A process exited; shutting down."
