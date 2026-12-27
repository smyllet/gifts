#!/bin/sh
set -eu

if [ -e "${STORAGE_PATH:-storage}/restore-unfinished" ]; then
  echo 'A restoration was interrupted: run db:restore again to put the data back.' >&2
  exit 1
fi

node ace migration:run --force
node ace maintenance:run
exec node bin/server.js
