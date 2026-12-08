#!/bin/sh
# Container entrypoint: apply pending database migrations, then start the API.
# Migrations are idempotent, so this is safe on every restart.
set -e

echo "Applying database migrations..."
node_modules/.bin/knex migrate:latest

echo "Starting Kryptic backend..."
exec node dist/src/app.js
