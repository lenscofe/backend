#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# Deploy (or update) the whole LENS stack on the server. Safe to run for every release.
#
#   ./deploy.sh              build → migrate → restart
#   ./deploy.sh --pull       git pull all four repos first
#   ./deploy.sh --seed       first deploy: also seed catalogue, homepage, owner and bucket policy
#
# Run from /srv/lens/backend/deploy (or anywhere: it changes to its own folder).
# ─────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")"

PULL=false
SEED=false
for arg in "$@"; do
  case "$arg" in
    --pull) PULL=true ;;
    --seed) SEED=true ;;
    *) echo "Unknown option: $arg"; exit 2 ;;
  esac
done

[[ -f lens.env ]] || { echo "✗ lens.env is missing: cp lens.env.example lens.env, fill it in, chmod 600 lens.env"; exit 1; }
for repo in ../../web ../../admin ../../miniapp; do
  [[ -d "$repo" ]] || { echo "✗ $repo not found. Clone all four repos side by side in /srv/lens"; exit 1; }
done

COMPOSE=(docker compose --env-file lens.env -f docker-compose.yml)
DOMAIN=$(grep -E '^DOMAIN=' lens.env | cut -d= -f2- | tr -d ' ')

if $PULL; then
  for repo in .. ../../web ../../admin ../../miniapp; do
    echo "→ git pull $(basename "$(cd "$repo" && pwd)")"
    git -C "$repo" pull --ff-only
  done
fi

echo "→ building images"
DOCKER_BUILDKIT=1 "${COMPOSE[@]}" build --pull

echo "→ applying database migrations"
"${COMPOSE[@]}" run --rm --no-deps api node dist/scripts/migrate.js

if $SEED; then
  echo "→ seeding catalogue, homepage, settings and owner account"
  "${COMPOSE[@]}" run --rm --no-deps api node dist/scripts/seed.js
  "${COMPOSE[@]}" run --rm --no-deps api node dist/scripts/setup-storage.js
fi

echo "→ starting"
"${COMPOSE[@]}" up -d --remove-orphans

wait_healthy() {
  local service=$1
  for _ in $(seq 1 45); do
    local id status
    id=$("${COMPOSE[@]}" ps -q "$service")
    status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || echo starting)
    if [[ "$status" == "healthy" || "$status" == "running" ]]; then
      echo "  ✓ $service $status"
      return 0
    fi
    sleep 2
  done
  echo "✗ $service did not become healthy. Recent logs:"
  "${COMPOSE[@]}" logs --tail 60 "$service"
  return 1
}

echo "→ waiting for health checks"
wait_healthy api
wait_healthy web
wait_healthy admin
wait_healthy miniapp
wait_healthy caddy

docker image prune -f >/dev/null
echo "✓ LENS is live:"
echo "    https://${DOMAIN}          website"
echo "    https://admin.${DOMAIN}    staff dashboard"
echo "    https://tg.${DOMAIN}       Telegram Mini App"
echo "    https://api.${DOMAIN}      API (health: /health)"
