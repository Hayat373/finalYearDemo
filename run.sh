#!/usr/bin/env bash
# Starts the API (port 8000) and the web app (port 5173). Ctrl+C stops both.
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/backend"
if [ ! -d .venv ]; then
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt
fi
env -u PYTHONPATH .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 &
API_PID=$!
cd "$ROOT/frontend"
[ -d node_modules ] || npm install
trap 'kill $API_PID 2>/dev/null' EXIT
npx vite --host --port 5173
