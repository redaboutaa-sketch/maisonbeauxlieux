#!/usr/bin/env bash
set -euo pipefail

root="$(mktemp -d /tmp/maison-support-test.XXXXXX)"
port="$(node -e 'const s=require("net").createServer(); s.listen(0,"127.0.0.1",()=>{ console.log(s.address().port); s.close() })')"
cleanup() {
  if [[ -n "${preview_pid:-}" ]]; then kill "$preview_pid" 2>/dev/null || true; fi
  if [[ -n "${pg_container:-}" ]]; then docker rm -f "$pg_container" > /dev/null 2>&1 || true
  else pg_ctl -D "$root/pg" -m immediate stop > /dev/null 2>&1 || true; fi
  rm -rf "$root"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
if command -v initdb > /dev/null 2>&1; then
  initdb -D "$root/pg" --username=maison_fixture --auth=trust --no-locale --encoding=UTF8 > /dev/null
  pg_ctl -D "$root/pg" -l "$root/postgres.log" -o "-h 127.0.0.1 -p $port -k $root" -w start > /dev/null
  createdb -h 127.0.0.1 -p "$port" -U maison_fixture maison_support_fixture
else
  # Sans serveur PostgreSQL local : base jetable dans un conteneur, publiée sur 127.0.0.1 uniquement.
  pg_container="maison-fixture-$port"
  docker run -d --rm --name "$pg_container" -p "127.0.0.1:$port:5432" --tmpfs /var/lib/postgresql/data \
    -e POSTGRES_USER=maison_fixture -e POSTGRES_DB=maison_support_fixture -e POSTGRES_HOST_AUTH_METHOD=trust \
    -e POSTGRES_INITDB_ARGS="--no-locale --encoding=UTF8" postgres:16-alpine > /dev/null
  for i in {1..60}; do
    docker exec "$pg_container" pg_isready -h 127.0.0.1 -U maison_fixture -d maison_support_fixture > /dev/null 2>&1 && break
    sleep 0.5
  done
  sleep 1
fi
export DATABASE_URL="postgresql://maison_fixture@127.0.0.1:$port/maison_support_fixture"
export NODE_ENV=test REPLIT_DEPLOYMENT=0 SESSION_SECRET="synthetic-integration-fixture-not-for-use-on-a-site"
export SUPPORT_MAIL_MODE=disabled SMTP_HOST= SMTP_PORT= SMTP_FROM= SMTP_USER= SMTP_PASS= SUPPORT_TEAM_EMAIL=
export REVIEW_INVITES_MODE=disabled

# Prepare a blank schema, then verify the development merge command is
# idempotent. All subsequent fixtures are written to this temporary database.
npm run db:push < /dev/null
npm run db:support
npm run db:agenda
npm run db:review
npm run db:planning
npm run db:credit
npm run db:coworking
npm run db:media
npm run db:tarif
npm run db:payment
npm run db:seo
npm run db:geo
npm run db:google
npm run db:modeles
npm run db:commercial
npm run db:elearning
if [[ "${1:-}" == "--planning-demo" ]]; then
  # Aperçu de démonstration isolé : jeu synthétique puis serveur local, pour les tests navigateur.
  PLANNING_DEMO_TARGET=fixture ./node_modules/.bin/tsx script/seed-planning-demo.ts > "${3:?Indiquer le fichier de sortie du jeu de démonstration}"
  chmod 600 "$3"
  export PORT="${2:?Indiquer le port libre de l’aperçu}"
  node --import tsx server/index.ts &
  preview_pid=$!
  wait "$preview_pid"
elif [[ "${1:-}" == "--planning" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-planning.ts "$@"
elif [[ "${1:-}" == "--agenda" ]]; then
  shift
  ./node_modules/.bin/tsx script/verify-agenda.ts
elif [[ "${1:-}" == "--reviews" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-reviews.ts
elif [[ "${1:-}" == "--photos" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-space-photos.ts "$@"
elif [[ "${1:-}" == "--tarifs" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-tarifs.ts "$@"
elif [[ "${1:-}" == "--payments" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-payments.ts "$@"
elif [[ "${1:-}" == "--training-calendar" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-training-calendar.ts "$@"
elif [[ "${1:-}" == "--packs" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-packs.ts "$@"
elif [[ "${1:-}" == "--visibilite" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-visibilite.ts "$@"
elif [[ "${1:-}" == "--avis-google" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-google-reviews.ts "$@"
elif [[ "${1:-}" == "--modeles" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-modeles.ts "$@"
elif [[ "${1:-}" == "--commercial" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-commercial.ts "$@"
elif [[ "${1:-}" == "--retro" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-retro.ts "$@"
elif [[ "${1:-}" == "--vat" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-vat.ts "$@"
elif [[ "${1:-}" == "--settlement" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-settlement.ts "$@"
elif [[ "${1:-}" == "--coworking" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-coworking.ts "$@"
elif [[ "${1:-}" == "--indicators" ]]; then
  shift
  MAISON_FIXTURE_DIR="$root" ./node_modules/.bin/tsx script/verify-indicators.ts "$@"
else
  ./node_modules/.bin/tsx script/verify-support.ts
fi

if [[ "${1:-}" == "--keep-preview" ]]; then
  export PORT="${2:?Indiquer le port libre de l’aperçu de test}"
  if [[ -f "$root/review-browser.json" ]]; then cp "$root/review-browser.json" "${3:?Indiquer la destination temporaire de la fixture navigateur}"; fi
  node --import tsx server/index.ts &
  preview_pid=$!
  wait "$preview_pid"
elif [[ "${1:-}" == "--browser-reviews" ]]; then
  test -f "$root/review-browser.json"
  export PORT="$(node -e 'const s=require("net").createServer(); s.listen(0,"127.0.0.1",()=>{ console.log(s.address().port); s.close() })')"
  node --import tsx server/index.ts > "$root/preview.log" 2>&1 &
  preview_pid=$!
  for i in {1..30}; do
    if curl -fsS "http://127.0.0.1:$PORT/temoignages" > /dev/null 2>&1; then break; fi
    sleep 1
  done
  node script/browser-seo-check.mjs "http://127.0.0.1:$PORT" --review-fixture "$root/review-browser.json"
fi
