#!/usr/bin/env bash
# Restaure un dump dans une base dédiée du conteneur mbl-db puis compare à la source.
# Usage : restore-verify.sh <dossier_sauvegarde> <base_cible>
# Refuse d'écraser une base existante.
set -euo pipefail
umask 077
SRC=$1; DB=$2; ROOT=/opt/maisonbeauxlieux
[[ "$DB" =~ ^mbl_[a-z0-9_]+$ ]] || { echo "nom de base invalide"; exit 2; }
( cd "$SRC" && sha256sum -c prod.dump.sha256 ) || { echo "EMPREINTE INVALIDE"; exit 3; }
P(){ docker exec -i -e PGOPTIONS="-c TimeZone=UTC -c DateStyle=ISO,MDY -c extra_float_digits=1 -c IntervalStyle=postgres" mbl-db psql -U mbl_admin -XAtq -v ON_ERROR_STOP=1 -F $'\t' "$@"; }
[ -z "$(P -d postgres -c "SELECT 1 FROM pg_database WHERE datname='$DB'")" ] || { echo "La base $DB existe déjà : arrêt"; exit 4; }
REL=${SRC#$ROOT/backups/}
START=$(date +%s)
P -d postgres -c "CREATE DATABASE $DB"
# rôles applicatifs Neon/Replit absents : --no-owner/--no-privileges ; extensions recréées par le dump
docker exec mbl-db pg_restore -U mbl_admin -d "$DB" --no-owner --no-privileges --exit-on-error -j 2 "/backups/$REL/prod.dump" 2> "$SRC/restore-$DB.log" || { echo "pg_restore a échoué, voir $SRC/restore-$DB.log"; exit 5; }
END=$(date +%s)
echo "restore_seconds=$((END-START))" >> "$SRC/timing.txt"
TABLES=$(P -d "$DB" -c "SELECT quote_ident(table_schema)||'.'||quote_ident(table_name) FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema !~ '^pg_' AND table_schema<>'information_schema' ORDER BY 1")
: > "$SRC/counts-$DB.tsv"
for t in $TABLES; do P -d "$DB" -c "SELECT '$t', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '-') FROM $t x" >> "$SRC/counts-$DB.tsv"; done
P -d "$DB" -c "SELECT schemaname, sequencename, last_value FROM pg_sequences ORDER BY 1,2" > "$SRC/sequences-$DB.tsv"
P -d "$DB" -c "SELECT conrelid::regclass, conname, contype FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' ORDER BY 1,2" > "$SRC/constraints-$DB.tsv"
P -d "$DB" -c "SELECT schemaname, tablename, indexname FROM pg_indexes WHERE schemaname !~ '^pg_' AND schemaname<>'information_schema' ORDER BY 1,2,3" > "$SRC/indexes-$DB.tsv"
P -d "$DB" -c "SELECT conrelid::regclass, conname FROM pg_constraint WHERE NOT convalidated" > "$SRC/unvalidated-$DB.tsv"
# Séquences : prochaine valeur > max(id) pour chaque colonne liée à une séquence/identité
P -d "$DB" -c "
SELECT format('%s.%s', c.table_schema, c.table_name), c.column_name, s.last_value,
  (xpath('/row/m/text()', query_to_xml(format('SELECT max(%I) AS m FROM %I.%I', c.column_name, c.table_schema, c.table_name), false, true, '')))[1]::text
FROM information_schema.columns c
JOIN pg_sequences s ON s.schemaname=c.table_schema AND s.sequencename = pg_get_serial_sequence(format('%I.%I',c.table_schema,c.table_name), c.column_name)::regclass::text::name
   OR (s.schemaname||'.'||s.sequencename) = pg_get_serial_sequence(format('%I.%I',c.table_schema,c.table_name), c.column_name)
WHERE pg_get_serial_sequence(format('%I.%I',c.table_schema,c.table_name), c.column_name) IS NOT NULL ORDER BY 1" > "$SRC/seqcheck-$DB.tsv"
echo "== Comparaison table par table (source | restauré | écart | empreinte)"
join -t $'\t' -a1 -a2 -e 'ABSENTE' -o 0,1.2,2.2,1.3,2.3 <(sort "$SRC/counts.tsv") <(sort "$SRC/counts-$DB.tsv") | \
  awk -F'\t' '{ d=($3=="ABSENTE"||$2=="ABSENTE")?"?":$3-$2; f=($4==$5)?"identique":"DIFFÉRENTE"; printf "%-40s %8s %8s %6s  %s\n",$1,$2,$3,d,f }' | tee "$SRC/compare-$DB.txt"
echo "== Séquences (source vs restauré)"; diff <(sort "$SRC/sequences.tsv") <(sort "$SRC/sequences-$DB.tsv") && echo "séquences identiques"
echo "== Séquences vs max(id)"; awk -F'\t' '{ ok = ($4=="" || $3+0 >= $4+0) ? "OK" : "TROP BASSE"; print $1, $2, "last="$3, "max="$4, ok }' "$SRC/seqcheck-$DB.tsv"
echo "== Contraintes"; diff <(sort "$SRC/constraints.tsv") <(sort "$SRC/constraints-$DB.tsv") && echo "contraintes identiques"; [ -s "$SRC/unvalidated-$DB.tsv" ] && echo "NON VALIDÉES:" && cat "$SRC/unvalidated-$DB.tsv" || echo "toutes validées"
echo "== Index"; diff <(sort "$SRC/indexes.tsv") <(sort "$SRC/indexes-$DB.tsv") && echo "index identiques"
cat "$SRC/timing.txt"
