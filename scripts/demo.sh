#!/usr/bin/env bash
# Start the offline Pehle demo: Moto-backed API on 8765 and the React app on 5173.
# Installs local dependencies on first run. Uses no AWS account.
# Sends nothing unless .env switches on the WhatsApp alert (docs/whatsapp.md).
set -euo pipefail
cd "$(dirname "$0")/.."

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing $1. $2" >&2; exit 1; }; }
need python3 "Install Python 3.11 or newer."
need npm "Install Node 20 or newer."
python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' || { echo "Python 3.11 or newer is required." >&2; exit 1; }
node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 20 ? 1 : 0)' || { echo "Node 20 or newer is required." >&2; exit 1; }

for port in 8765 5173; do
  if lsof -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $port is already in use. Stop the other server first." >&2
    exit 1
  fi
done

if [ ! -x backend/.venv/bin/python ]; then
  echo "Creating backend/.venv and installing the API…"
  python3 -m venv backend/.venv
  backend/.venv/bin/python -m pip install --quiet './backend[dbtest]'
fi
if [ ! -d frontend/node_modules ]; then
  echo "Installing frontend packages…"
  npm --prefix frontend ci --silent
fi

backend/.venv/bin/python backend/local_demo.py &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT INT TERM

for _ in $(seq 1 50); do
  curl -sf http://127.0.0.1:8765/local/status >/dev/null 2>&1 && break
  kill -0 "$api" 2>/dev/null || { echo "The API exited during startup." >&2; exit 1; }
  sleep 0.2
done

echo
echo "Pehle demo (simulated night, local only)"
echo "  App:        http://localhost:5173"
echo "  Story mode: http://localhost:5173/?story=1"
echo "Press Ctrl+C to stop both servers."
echo
npm --prefix frontend run dev -- --strictPort
