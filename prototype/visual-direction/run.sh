#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT="${PORT:-8137}"
exec python3 -m http.server "$PORT" --directory prototype/visual-direction
