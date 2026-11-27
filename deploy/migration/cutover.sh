#!/usr/bin/env bash
# Bascule Replit -> VPS, par phases. Chaque phase exige un accord explicite.
#   freeze   : base Replit en lecture seule (+ coupure des connexions existantes), relevé de la dernière demande
#   final    : sauvegarde finale, restauration dans mbl_prod, contrôles 60 tables + dernière demande
#   expose   : démarre mbl-app-prod derrière Traefik pour maisonbeauxlieux.com / www
#   unfreeze : RETOUR ARRIÈRE — rouvre les écritures sur Replit (seulement si le VPS n'a reçu aucune écriture)
set -euo pipefail
ROOT=/opt/maisonbeauxlieux; URL=$(tr -d '\r\n' < $ROOT/secrets/replit-prod.url)
DC="docker compose -f $ROOT/repo/deploy/compose.yml --env-file $ROOT/env/compose.env --profile prod"
export PGSSLMODE=require PGCONNECT_TIMEOUT=15 PGAPPNAME=mbl-cutover
R(){ PGOPTIONS="-c default_transaction_read_only=on" psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
case "${1:-}" in
freeze)
  date -u +%FT%TZ > $ROOT/backups/freeze-start.txt
  psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "ALTER DATABASE neondb SET default_transaction_read_only = on"
  psql "$URL" -XAtq -c "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()"
  [ "$(psql "$URL" -XAtq -c 'SHOW default_transaction_read_only')" = on ] && echo "Replit gelé (lecture seule)"
  R "SELECT reference, created_at FROM support_threads ORDER BY created_at DESC LIMIT 1" > $ROOT/backups/last-request.txt
  echo "dernière demande : $(cut -c1-7 $ROOT/backups/last-request.txt)…" ;;
final)
  D=$($ROOT/repo/deploy/migration/snapshot.sh final | head -1)
  $DC stop app-prod >/dev/null 2>&1 || true
  docker exec mbl-db psql -U mbl_admin -d postgres -qc "DROP DATABASE IF EXISTS mbl_prod_rehearsal" -c "ALTER DATABASE mbl_prod RENAME TO mbl_prod_rehearsal" 2>/dev/null || true
  $ROOT/repo/deploy/migration/restore-verify.sh "$D" mbl_prod
  N=$(grep -c ' identique$' "$D/compare-mbl_prod.txt"); T=$(wc -l < "$D/compare-mbl_prod.txt")
  REF=$(cut -f1 -d'|' $ROOT/backups/last-request.txt | cut -f1)
  F=$(docker exec mbl-db psql -U mbl_admin -XAtq -d mbl_prod -c "SELECT count(*) FROM support_threads WHERE reference='$REF'")
  echo "tables identiques $N/$T ; dernière demande présente : $F"
  [ "$N" = "$T" ] && [ "$F" = 1 ] && echo "CONTRÔLES OK" || { echo "CONTRÔLES EN ÉCHEC : lancer « cutover.sh unfreeze »"; exit 1; } ;;
expose)
  sed -i 's/^MBL_PROD_TRAEFIK=.*/MBL_PROD_TRAEFIK=true/' $ROOT/env/compose.env
  $DC up -d app-prod ;;
unfreeze)
  psql "$URL" -XAtq -v ON_ERROR_STOP=1 -c "ALTER DATABASE neondb RESET default_transaction_read_only"
  echo "Replit rouvert aux écritures" ;;
*) echo "usage: $0 freeze|final|expose|unfreeze"; exit 2 ;;
esac
