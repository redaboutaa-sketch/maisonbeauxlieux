#!/usr/bin/env bash
# Sauvegarde cohérente, en LECTURE SEULE, de la base de production Replit.
# - URL lue dans /opt/maisonbeauxlieux/secrets/replit-prod.url (fichier 600, jamais affiché)
# - Un instantané REPEATABLE READ est exporté ; pg_dump et les comptages l'utilisent tous les deux.
# Usage : snapshot.sh [label]
set -euo pipefail
umask 077
ROOT=/opt/maisonbeauxlieux; URLF=${URLF:-$ROOT/secrets/replit-prod.url}
[ -s "$URLF" ] || { echo "Fichier $URLF absent"; exit 2; }
URL=$(tr -d '\r\n' < "$URLF")
export PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=0 -c TimeZone=UTC -c DateStyle=ISO,MDY -c extra_float_digits=1 -c IntervalStyle=postgres"
export PGCONNECT_TIMEOUT=15 PGSSLMODE=${PGSSLMODE:-require} PGAPPNAME=mbl-migration-readonly
TS=$(date -u +%Y%m%dT%H%M%SZ); OUT=$ROOT/backups/${TS}-${1:-validation}; mkdir -p "$OUT"
PGBIN=${PGBIN:-/usr/bin}
coproc PSQL { "$PGBIN/psql" "$URL" -XAtq -v ON_ERROR_STOP=1 -F $'\t' 2>&1; }
q(){ printf '%s\n\\echo __END__\n' "$1" >&"${PSQL[1]}"; while IFS= read -r l <&"${PSQL[0]}"; do [ "$l" = __END__ ] && break; printf '%s\n' "$l"; done; }
q "BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY;" >/dev/null
SNAP=$(q "SELECT pg_export_snapshot();")
[[ "$SNAP" =~ ^[0-9A-F-]+$ ]] || { echo "Instantané impossible : $SNAP"; exit 3; }
q "SELECT now(), current_database(), current_setting('server_version'), pg_size_pretty(pg_database_size(current_database())), current_setting('transaction_read_only');" > "$OUT/source-info.tsv"
q "SELECT extname, extversion FROM pg_extension ORDER BY 1;" > "$OUT/extensions.tsv"
q "SELECT n.nspname FROM pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' ORDER BY 1;" > "$OUT/schemas.tsv"
q "SELECT schemaname, sequencename, last_value FROM pg_sequences ORDER BY 1,2;" > "$OUT/sequences.tsv"
q "SELECT n.nspname, t.typname, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid JOIN pg_namespace n ON n.oid=t.typnamespace GROUP BY 1,2 ORDER BY 1,2;" > "$OUT/enums.tsv"
q "SELECT conrelid::regclass, conname, contype FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' ORDER BY 1,2;" > "$OUT/constraints.tsv"
q "SELECT schemaname, tablename, indexname FROM pg_indexes WHERE schemaname !~ '^pg_' AND schemaname<>'information_schema' ORDER BY 1,2,3;" > "$OUT/indexes.tsv"
TABLES=$(q "SELECT quote_ident(table_schema)||'.'||quote_ident(table_name) FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema !~ '^pg_' AND table_schema<>'information_schema' ORDER BY 1;")
: > "$OUT/counts.tsv"
for t in $TABLES; do q "SELECT '$t', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '-') FROM $t x;" >> "$OUT/counts.tsv"; done
# Indicateurs métier (sans données personnelles)
{
  q "SELECT 'support_mail', kind, status, count(*) FROM support_mail GROUP BY 2,3 ORDER BY 2,3;" || true
} > "$OUT/mail-queue.tsv"
START=$(date +%s)
"$PGBIN/pg_dump" "$URL" --snapshot="$SNAP" -Fc -Z 6 --no-owner --no-privileges -f "$OUT/prod.dump" 2> "$OUT/pg_dump.log"
END=$(date +%s)
q "COMMIT;" >/dev/null; printf '\\q\n' >&"${PSQL[1]}" || true
( cd "$OUT" && sha256sum prod.dump > prod.dump.sha256 )
echo "snapshot=$SNAP dump_seconds=$((END-START)) size=$(du -h "$OUT/prod.dump" | cut -f1)" > "$OUT/timing.txt"
chmod -R go-rwx "$OUT"
echo "$OUT"; cat "$OUT/timing.txt"; cat "$OUT/source-info.tsv"
