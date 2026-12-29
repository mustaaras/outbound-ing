#!/bin/sh
set -e

echo "Applying database schema..."
./node_modules/.bin/prisma db push --skip-generate || true

echo "Starting outbound.ing..."
exec node server.js
