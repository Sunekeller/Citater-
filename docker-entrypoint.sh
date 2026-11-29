#!/bin/sh
# Starter som root kun for at sikre, at de monterede mapper tilhører brugeren "node";
# selve appen (og scripts) kører derefter uden root-rettigheder.
set -e

if [ "$(id -u)" = "0" ]; then
  for dir in "${DATA_DIR:-/data}" "${BACKUP_DIR:-/backups}"; do
    mkdir -p "$dir"
    if [ "$(stat -c %u "$dir")" != "$(id -u node)" ]; then
      chown -R node:node "$dir"
    fi
  done
  exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node "$@"
fi

exec "$@"
