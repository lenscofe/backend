#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# Nightly PostgreSQL backup, in addition to AletCloud's own snapshots.
# Keeps 14 days of compressed dumps in /srv/lens/backups.
#
#   crontab -e:  15 3 * * *  /srv/lens/backend/deploy/backup-db.sh >> /srv/lens/backups/backup.log 2>&1
#   restore:     gunzip -c /srv/lens/backups/lens-YYYY-MM-DD.sql.gz | psql "$DATABASE_URL"
# ─────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")"

DATABASE_URL=$(grep -E '^DATABASE_URL=' lens.env | cut -d= -f2-)
BACKUP_DIR=${BACKUP_DIR:-/srv/lens/backups}
mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/lens-$(date +%F).sql.gz"

docker run --rm --network host -e DATABASE_URL="$DATABASE_URL" postgres:17-alpine \
  sh -c 'pg_dump --no-owner --no-privileges "$DATABASE_URL"' | gzip -9 > "$file.tmp"
mv "$file.tmp" "$file"
find "$BACKUP_DIR" -name 'lens-*.sql.gz' -mtime +14 -delete
echo "✓ $(date -Is) backup written: $file ($(du -h "$file" | cut -f1))"
