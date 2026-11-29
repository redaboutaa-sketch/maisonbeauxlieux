#!/usr/bin/env bash
# Répétition du retour arrière après écritures, sur une base PostgreSQL jetable et un réseau Docker dédiés
# (aucun lien avec la production, Traefik ou les autres sites). Données entièrement fictives (jeu « fixture »).
#   bash script/rollback-rehearsal.sh <image candidate> <image de référence> <dossier de sortie>
set -euo pipefail
NEW=${1:?image candidate}; OLD=${2:?image de référence}; OUT=${3:?dossier de sortie}
NET=mbl-rollback-net; DB=mbl-rollback-db; APP=mbl-rollback-app
URL="postgresql://maison_fixture@$DB:5432/maison_support_fixture"
ROOT=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$OUT"; umask 077
cleanup() { docker rm -f "$APP" "$DB" >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
docker network create "$NET" >/dev/null
docker run -d --name "$DB" --network "$NET" -e POSTGRES_USER=maison_fixture -e POSTGRES_DB=maison_support_fixture -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
until docker exec "$DB" pg_isready -U maison_fixture -q; do sleep 1; done; sleep 2
node_run() { docker run --rm --network "$NET" -e DATABASE_URL="$URL" -e NODE_ENV=development -v "$ROOT":/app:ro -w /app node:22-bookworm-slim "$@"; }
node_run sh -c 'npm run -s db:push </dev/null >/dev/null && for m in support agenda review planning credit; do ./node_modules/.bin/tsx script/sync-support-dev.ts $m >/dev/null; done'
node_run env PLANNING_DEMO_TARGET=fixture ./node_modules/.bin/tsx script/seed-planning-demo.ts > "$OUT/comptes-fictifs.json"
SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
start_app() {
  docker rm -f "$APP" >/dev/null 2>&1 || true
  docker run -d --name "$APP" --network "$NET" -e DATABASE_URL="$URL" -e SESSION_SECRET="$SECRET" -e NODE_ENV=production -e PORT=5000 \
    -e SUPPORT_MAIL_MODE=disabled -e REVIEW_INVITES_MODE=disabled "$1" >/dev/null
  for _ in $(seq 1 60); do docker exec "$APP" node -e "fetch('http://127.0.0.1:5000/robots.txt').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && return 0; sleep 1; done
  docker logs "$APP" | tail -20; return 1
}
snapshot() {
  docker exec "$DB" psql -U maison_fixture -d maison_support_fixture -tA -F' ' -c "
    select 'occupations_actives', count(*) from agenda_occupations where released_at is null
    union all select 'credit_uses_' || status, count(*) from credit_uses group by status
    union all select 'mouvements_' || kind, count(*) from credit_movements group by kind
    union all select 'sessions_staff_' || coalesce(staff::text, 'null'), count(*) from agenda_sessions group by staff
    union all select 'dossier_chloe_forfait_' || d.status, count(*) from agenda_dossiers d join support_threads t on t.id = d.thread_id where t.email = 'demo-chloe@example.test' group by d.status
    order by 1"
}
rehearse() { docker run --rm --network "$NET" -v "$ROOT":/app:ro -v "$OUT":/out -w /app node:22-bookworm-slim node script/rollback-rehearsal.mjs "http://$APP:5000" /out/comptes-fictifs.json "$1"; }
MAP() { docker exec "$DB" psql -U maison_fixture -d maison_support_fixture -tAc "select string_agg(id||'='||slug, ',' order by slug) from spaces where slug in ('demo-planning-salle-a','demo-planning-salle-b','demo-planning-salle-d','demo-planning-salle-e','demo-planning-salle-f','demo-planning-salle-g')"; }
EDITOR() { docker exec "$DB" psql -U maison_fixture -d maison_support_fixture -tAc "select id from users where email = 'demo-direction@example.test'"; }
{
  echo "## 1. Nouvelle version $NEW · état initial"; start_app "$NEW"; snapshot; rehearse etat
  echo "## 2. Nouvelle version · écritures (forfait débité, prolongé de 30 min, autre forfait débité puis annulé)"; rehearse ecritures; snapshot
  echo "## 3. Procédure corrigée : export puis retrait des règles d'espace avant le changement d'image"
  docker exec "$DB" psql -U maison_fixture -d maison_support_fixture -tAc "copy (select row_to_json(p) from agenda_policies p) to stdout" > "$OUT/regles-avant-retour.jsonl"
  echo "règles exportées : $(wc -l < "$OUT/regles-avant-retour.jsonl")"
  docker exec "$DB" psql -U maison_fixture -d maison_support_fixture -qc "delete from agenda_policies"
  echo "## 4. Retour à l'image de référence $OLD"; start_app "$OLD"; echo "démarrage : OK"; rehearse ancienne; snapshot
  echo "## 5. Retour sur la nouvelle version $NEW, réapplication idempotente des règles"; start_app "$NEW"
  node_run env SPACE_RULES_MAP="$(MAP)" SPACE_RULES_APPLY=1 SPACE_RULES_EDITOR="$(EDITOR)" ./node_modules/.bin/tsx script/apply-space-rules.ts | cut -c1-90
  rehearse reconciliation; snapshot
  echo "## 6. Rapport de réconciliation (lecture seule)"; node_run env PGOPTIONS="-c default_transaction_read_only=on" ./node_modules/.bin/tsx script/planning-rules-report.ts | sed -n '/Réconciliation/,/^$/p'
  echo "## 7. Correction explicite de la direction (écart signalé), puis soldes"; rehearse correction; snapshot
} 2>&1 | tee "$OUT/repetition-retour-arriere.txt"
