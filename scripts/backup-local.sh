#!/usr/bin/env bash
set -euo pipefail

backup_root="${SIGNAL_BACKUP_DIR:-/var/backups/signal}"
case "$backup_root" in
  /var/backups/signal|/mnt/*/signal-backups) ;;
  *) echo "Refusing unsafe SIGNAL_BACKUP_DIR: $backup_root" >&2; exit 1 ;;
esac
mkdir -p "$backup_root"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
archive="$backup_root/signal-postgres-$stamp.sql.gz"
docker exec supabase-db pg_dump -U postgres -d postgres --schema=signal --no-owner --no-privileges | gzip -9 > "$archive"
sha256sum "$archive" > "$archive.sha256"
find "$backup_root" -maxdepth 1 -type f -name 'signal-postgres-*' -mtime +14 -print -delete
echo "Backup written: $archive"
