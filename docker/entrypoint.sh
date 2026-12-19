#!/bin/sh
set -eu

node ace migration:run --force
node ace maintenance:run
exec node bin/server.js
