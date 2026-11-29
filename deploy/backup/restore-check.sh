#!/usr/bin/env bash
# Test de restauration : dernière sauvegarde quotidienne -> base isolée mbl_restorecheck (jamais branchée
# à une application), comparaison table par table avec les empreintes de la sauvegarde, puis suppression.
set -euo pipefail
ROOT=/opt/maisonbeauxlieux; DB=mbl_restorecheck
LAST=$(ls -1d "$ROOT"/backups/daily/*-daily 2>/dev/null | sort | tail -1); [ -n "$LAST" ] || { echo "aucune sauvegarde"; exit 2; }
P(){ docker exec -i mbl-db psql -U mbl_admin -XAtq -v ON_ERROR_STOP=1 "$@"; }
P -d postgres -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)"
"$ROOT/repo/deploy/migration/restore-verify.sh" "$LAST" "$DB" > "$LAST/restore-check.txt" 2>&1 || { echo "$(date -u +%FT%TZ) ÉCHEC restauration $LAST"; exit 5; }
BAD=$(( $(grep -c "DIFFÉRENTE\|ABSENTE" "$LAST/compare-$DB.txt" || true) + $(awk -F'\t' '$4!="" && $3+0 < $4+0' "$LAST/seqcheck-$DB.tsv" | wc -l) ))
N=$(wc -l < "$LAST/compare-$DB.txt")
P -d postgres -c "DROP DATABASE $DB WITH (FORCE)"
[ "$BAD" = 0 ] || { echo "$(date -u +%FT%TZ) ÉCHEC $BAD écarts ($LAST)"; exit 6; }
echo "$(date -u +%FT%TZ) OK restauration $LAST : $N tables identiques, base isolée supprimée"
