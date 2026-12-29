#!/usr/bin/env bash
# Safe non-destructive update script for Everlain Independent Server
set -euo pipefail

REPO_DIR="${EVERLAIN_DIR:-/opt/everlain}"
cd "$REPO_DIR"

echo "[everlain-update] 1/4 Creando respaldo previo de bases de datos..."
bash "$REPO_DIR/deploy/independent-server/backup-everlain.sh"

echo "[everlain-update] 2/4 Descargando últimos cambios de main..."
git pull --ff-only origin main

echo "[everlain-update] 3/4 Instalando dependencias y compilando..."
npm ci
npm run build

echo "[everlain-update] 4/4 Reiniciando servicio systemd..."
sudo systemctl restart everlain
sleep 2
curl -fsS http://127.0.0.1:3001/api/health
echo ""
echo "[everlain-update] Actualización completada con éxito."
