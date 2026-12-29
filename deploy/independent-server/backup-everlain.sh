#!/usr/bin/env bash
# Everlain Automated SQLite Backup Script (14-day retention, 100% OSS)
set -euo pipefail

DATA_DIR="${EVERLAIN_DATA_DIR:-/opt/everlain/data}"
BACKUP_DIR="${EVERLAIN_BACKUP_DIR:-$DATA_DIR/backups}"
RETENTION_DAYS="${EVERLAIN_BACKUP_RETENTION_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"

mkdir -p "$BACKUP_DIR"

for db in everlain-auth.db everlain-sync.db everlain-github-broker.db; do
  if [ -f "$DATA_DIR/$db" ]; then
    cp -p "$DATA_DIR/$db" "$BACKUP_DIR/${STAMP}-${db}"
    echo "[everlain-backup] Copiado: $BACKUP_DIR/${STAMP}-${db}"
  fi
done

find "$BACKUP_DIR" -type f -name "*.db" -mtime "+$RETENTION_DAYS" -delete
echo "[everlain-backup] Retención aplicada (${RETENTION_DAYS} días)."
