#!/bin/sh
set -e

echo "Applying database migrations..."
node_modules/.bin/knex migrate:latest

echo "Starting Kryptic backend..."
exec node dist/src/app.js
