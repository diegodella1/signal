#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "$project_dir" != "/home/diego/Documents/signal" ]]; then
  echo "Refusing to provision outside the SIGNAL workspace." >&2
  exit 1
fi
target="$project_dir/.env.production"
password_file="$project_dir/.signal-admin-password"
supabase_env="/opt/supabase/docker/.env"
if [[ -f "$target" ]]; then
  current_hash="$(sed -n 's/^ADMIN_PASSWORD_HASH=//p' "$target" | head -n 1)"
  if [[ "$current_hash" == \$argon2id\$* ]]; then
    temp_env="$(mktemp "$project_dir/.env.production.repair.XXXXXX")"
    while IFS= read -r line; do
      if [[ "$line" == ADMIN_PASSWORD_HASH=* ]]; then printf "ADMIN_PASSWORD_HASH='%s'\n" "$current_hash"; else printf '%s\n' "$line"; fi
    done < "$target" > "$temp_env"
    chmod 600 "$temp_env"
    mv "$temp_env" "$target"
    echo "Escaped the Argon2 hash for Docker Compose."
  else
    echo "Production environment already exists; leaving it unchanged."
  fi
  exit 0
fi
if [[ ! -r "$supabase_env" ]]; then
  echo "Cannot read local Supabase environment: $supabase_env" >&2
  exit 1
fi

read_value() {
  sed -n "s/^$1=//p" "$supabase_env" | head -n 1
}

postgres_password="$(read_value POSTGRES_PASSWORD)"
service_role_key="$(read_value SERVICE_ROLE_KEY)"
openai_key="$(read_value OPENAI_API_KEY)"
if [[ ${#postgres_password} -lt 24 || ${#service_role_key} -lt 80 ]]; then
  echo "Local Supabase credentials are incomplete." >&2
  exit 1
fi

admin_password="$(openssl rand -base64 24 | tr -d '\n')"
cron_secret="$(openssl rand -hex 32)"
admin_hash="$(cd "$project_dir" && NODE_OPTIONS=--conditions=react-server pnpm exec tsx scripts/hash-admin-password.ts "$admin_password" | tail -n 1)"
umask 077
printf '%s\n' "$admin_password" > "$password_file"
{
  printf '%s\n' 'NEXT_PUBLIC_SITE_URL=https://signal.diegodella.ar'
  printf '%s\n' 'SIGNAL_DEMO_MODE=false'
  printf 'DATABASE_URL=postgresql://postgres:%s@supabase-db:5432/postgres?schema=signal\n' "$postgres_password"
  printf 'DIRECT_URL=postgresql://postgres:%s@supabase-db:5432/postgres?schema=signal\n' "$postgres_password"
  printf '%s\n' 'SUPABASE_URL=https://supabase.diegodella.ar'
  printf '%s\n' 'SUPABASE_INTERNAL_URL=http://supabase-kong:8000'
  printf 'SUPABASE_SERVICE_ROLE_KEY=%s\n' "$service_role_key"
  printf '%s\n' 'SUPABASE_TTS_BUCKET=signal-audio'
  printf 'JAMENDO_CLIENT_ID=%s\n' "${JAMENDO_CLIENT_ID:-}"
  printf 'OPENAI_API_KEY=%s\n' "${OPENAI_API_KEY:-$openai_key}"
  printf '%s\n' 'OPENAI_EDITORIAL_MODEL=gpt-4.1-mini-2025-04-14'
  printf '%s\n' 'OPENAI_TTS_MODEL=gpt-audio-1.5'
  printf '%s\n' 'OPENAI_TTS_FALLBACK_MODEL=tts-1-hd'
  printf '%s\n' 'OPENAI_TTS_VOICE=cedar'
  printf '%s\n' 'OPENAI_TTS_FALLBACK_VOICE=nova'
  printf '%s\n' 'OPENAI_TTS_INSTRUCTIONS_VERSION=v2'
  printf 'CRON_SECRET=%s\n' "$cron_secret"
  printf "ADMIN_PASSWORD_HASH='%s'\n" "$admin_hash"
  printf '%s\n' 'ADMIN_SESSION_HOURS=12'
  printf '%s\n' 'NEWS_FEEDS_JSON=[{"publisher":"UN News","url":"https://news.un.org/feed/subscribe/en/news/all/rss.xml","quality":0.92},{"publisher":"BBC World","url":"https://feeds.bbci.co.uk/news/world/rss.xml","quality":0.88},{"publisher":"France 24","url":"https://www.france24.com/en/rss","quality":0.88},{"publisher":"Al Jazeera","url":"https://www.aljazeera.com/xml/rss/all.xml","quality":0.87}]'
  printf '%s\n' 'VISUAL_PROVIDERS=MET,AIC,NASA'
  printf '%s\n' 'SENTRY_DSN='
  printf '%s\n' 'NEXT_PUBLIC_ANALYTICS_ENABLED=false'
} > "$target"
chmod 600 "$target" "$password_file"
echo "Created .env.production and .signal-admin-password with mode 0600."
