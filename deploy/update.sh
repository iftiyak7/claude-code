#!/bin/sh
# Rebuild with the newest yt-dlp. Sites change often; run this weekly (see README).
set -e
cd "$(dirname "$0")/.."
git pull --ff-only || true
docker compose build --pull --no-cache app
docker compose up -d
docker image prune -f
