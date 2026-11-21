#!/usr/bin/env bash
set -euo pipefail

root="$(mktemp -d /tmp/maison-support-test.XXXXXX)"
port="$(node -e 'const s=require("net").createServer(); s.listen(0,"127.0.0.1",()=>{ console.log(s.address().port); s.close() })')"
cleanup() {
  if [[ -n "${preview_pid:-}" ]]; then kill "$preview_pid" 2>/dev/null || true; fi
  pg_ctl -D "$root/pg" -m immediate stop > /dev/null 2>&1 || true
  rm -rf "$root"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
initdb -D "$root/pg" --username=maison_fixture --auth=trust --no-locale --encoding=UTF8 > /dev/null
pg_ctl -D "$root/pg" -l "$root/postgres.log" -o "-h 127.0.0.1 -p $port -k $root" -w start > /dev/null
createdb -h 127.0.0.1 -p "$port" -U maison_fixture maison_support_fixture
export DATABASE_URL="postgresql://maison_fixture@127.0.0.1:$port/maison_support_fixture"
export NODE_ENV=test REPLIT_DEPLOYMENT=0 SESSION_SECRET="synthetic-integration-fixture-not-for-use-on-a-site"
export SUPPORT_MAIL_MODE=disabled SMTP_HOST= SMTP_PORT= SMTP_FROM= SMTP_USER= SMTP_PASS= SUPPORT_TEAM_EMAIL=

# Prepare a blank schema, then verify the development merge command is
# idempotent. All subsequent fixtures are written to this temporary database.
npm run db:push < /dev/null
npm run db:support
npm run db:agenda
if [[ "${1:-}" == "--agenda" ]]; then
  shift
  ./node_modules/.bin/tsx script/verify-agenda.ts
else
  ./node_modules/.bin/tsx script/verify-support.ts
fi

if [[ "${1:-}" == "--keep-preview" ]]; then
  export PORT="${2:?Indiquer le port libre de l’aperçu de test}"
  node --import tsx server/index.ts &
  preview_pid=$!
  wait "$preview_pid"
fi
