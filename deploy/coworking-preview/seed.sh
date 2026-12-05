#!/usr/bin/env bash
# Schéma et jeu fictif de la prévisualisation (base mbl-coworking-preview-db uniquement).
#   bash deploy/coworking-preview/seed.sh <dépôt> <fichier comptes fictifs (600)>
set -euo pipefail
REPO=${1:?dépôt}; OUT=${2:?fichier des comptes fictifs}
URL=postgresql://maison_fixture@mbl-coworking-preview-db:5432/maison_support_fixture
run() { docker run --rm --network mbl-coworking-preview_previewdb -e DATABASE_URL="$URL" -e NODE_ENV=development -v "$REPO":/app:ro -w /app node:22-bookworm-slim "$@"; }
run sh -c 'npm run -s db:push </dev/null >/dev/null && for m in support agenda review planning credit coworking; do ./node_modules/.bin/tsx script/sync-support-dev.ts $m >/dev/null; done'
umask 077
run env PLANNING_DEMO_TARGET=fixture PLANNING_DEMO_RESET=1 ./node_modules/.bin/tsx script/seed-planning-demo.ts > "$OUT"
docker exec -i mbl-coworking-preview-db psql -U maison_fixture -d maison_support_fixture -q < "$REPO/deploy/coworking-preview/catalogue-demo.sql"
echo "Prévisualisation : schéma et jeu fictif prêts ; comptes fictifs dans $OUT"
