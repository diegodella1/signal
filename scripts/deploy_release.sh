#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "$project_dir" != "/home/diego/Documents/signal" ]]; then
  echo "Refusing to deploy outside the SIGNAL workspace." >&2
  exit 1
fi
cd "$project_dir"
bash scripts/provision-production-env.sh

docker compose build app migrate
docker compose --profile release run --rm migrate pnpm db:deploy
docker compose --profile release run --rm migrate pnpm db:seed
docker compose --profile release run --rm migrate pnpm storage:init
docker compose --profile release run --rm migrate pnpm schedule:refresh
docker compose up -d app cron

for _ in $(seq 1 40); do
  if curl --fail --silent --show-error http://127.0.0.1:3464/api/health >/dev/null; then
    SIGNAL_BASE_URL=http://127.0.0.1:3464 node scripts/smoke-production.mjs
    docker compose ps
    exit 0
  fi
  sleep 3
done
docker compose logs --tail=120 app
echo "SIGNAL did not become healthy in time." >&2
exit 1
