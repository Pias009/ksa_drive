#!/bin/sh
# Nightly backup of the database and uploaded files into ~/goti-backups (kept 14 days).
# Copy that folder to another machine too: a backup on the same VPS is lost with the VPS.
set -eu
umask 077
cd "$(dirname "$0")/.."
out="$HOME/goti-backups"
day=$(date +%F)
mkdir -p "$out"
docker compose exec -T db pg_dump -U goti -d goti -Fc > "$out/db-$day.dump.part"
mv "$out/db-$day.dump.part" "$out/db-$day.dump"
docker compose exec -T app tar -C /app -czf - uploads > "$out/uploads-$day.tar.gz"
find "$out" -type f -mtime +14 -delete
