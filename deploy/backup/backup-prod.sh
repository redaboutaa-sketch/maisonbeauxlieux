#!/usr/bin/env bash
# Sauvegarde quotidienne cohérente de la base de production VPS (mbl_prod, conteneur mbl-db).
# Instantané REPEATABLE READ exporté : pg_dump et les comptages/empreintes utilisent le même instantané,
# ce qui permet à restore-check.sh de vérifier la restauration table par table.
# Sortie : /opt/maisonbeauxlieux/backups/daily/<horodatage>-daily/ ; rétention : KEEP (14) sauvegardes.
# Les sauvegardes de migration (backups/2026*) ne sont jamais touchées.
set -euo pipefail
umask 077
ROOT=/opt/maisonbeauxlieux; DB=${DB:-mbl_prod}; KEEP=${KEEP:-14}
TS=$(date -u +%Y%m%dT%H%M%SZ); REL=daily/${TS}-daily; OUT=$ROOT/backups/$REL; mkdir -p "$OUT"
export PGOPTS="-c default_transaction_read_only=on -c statement_timeout=0 -c TimeZone=UTC -c DateStyle=ISO,MDY -c extra_float_digits=1 -c IntervalStyle=postgres"
coproc PSQL { docker exec -i -e PGOPTIONS="$PGOPTS" -e PGAPPNAME=mbl-backup mbl-db psql -U mbl_admin -d "$DB" -XAtq -v ON_ERROR_STOP=1 -F $'\t' 2>&1; }
q(){ printf '%s\n\\echo __END__\n' "$1" >&"${PSQL[1]}"; while IFS= read -r l <&"${PSQL[0]}"; do [ "$l" = __END__ ] && break; printf '%s\n' "$l"; done; }
q "BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY;" >/dev/null
SNAP=$(q "SELECT pg_export_snapshot();")
[[ "$SNAP" =~ ^[0-9A-F-]+$ ]] || { echo "Instantané impossible : $SNAP"; exit 3; }
q "SELECT now(), current_database(), current_setting('server_version'), pg_size_pretty(pg_database_size(current_database())), current_setting('transaction_read_only');" > "$OUT/source-info.tsv"
q "SELECT schemaname, sequencename, last_value FROM pg_sequences ORDER BY 1,2;" > "$OUT/sequences.tsv"
q "SELECT conrelid::regclass, conname, contype FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' ORDER BY 1,2;" > "$OUT/constraints.tsv"
q "SELECT schemaname, tablename, indexname FROM pg_indexes WHERE schemaname !~ '^pg_' AND schemaname<>'information_schema' ORDER BY 1,2,3;" > "$OUT/indexes.tsv"
TABLES=$(q "SELECT quote_ident(table_schema)||'.'||quote_ident(table_name) FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema !~ '^pg_' AND table_schema<>'information_schema' ORDER BY 1;")
: > "$OUT/counts.tsv"
for t in $TABLES; do q "SELECT '$t', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '-') FROM $t x;" >> "$OUT/counts.tsv"; done
START=$(date +%s)
docker exec mbl-db pg_dump -U mbl_admin -d "$DB" --snapshot="$SNAP" -Fc -Z 6 --no-owner --no-privileges -f "/backups/$REL/prod.dump" 2> "$OUT/pg_dump.log"
END=$(date +%s)
q "COMMIT;" >/dev/null; printf '\\q\n' >&"${PSQL[1]}" || true
( cd "$OUT" && sha256sum prod.dump > prod.dump.sha256 )
echo "snapshot=$SNAP dump_seconds=$((END-START)) size=$(du -h "$OUT/prod.dump" | cut -f1) tables=$(wc -l < "$OUT/counts.tsv")" > "$OUT/timing.txt"
chmod -R go-rwx "$OUT"
# Rétention : uniquement les dossiers daily/*-daily, les plus anciens au-delà de KEEP
ls -1d "$ROOT"/backups/daily/*-daily 2>/dev/null | sort | head -n -"$KEEP" | while read -r old; do rm -rf -- "$old"; done
echo "$(date -u +%FT%TZ) OK $OUT $(cat "$OUT/timing.txt")"
